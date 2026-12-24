import { DurableObject } from "cloudflare:workers";
import {
  childSpan,
  formatTraceparent,
  type Logger,
  newTraceContext,
  parseTraceparent,
} from "@prism/observability";
import {
  type Allowance,
  type ClientOp,
  type PushResult,
  type RunStatus,
  type ServerMessage,
  type Snapshot,
  TERMINAL_RUN_STATUSES,
} from "@prism/protocol";
import { SOCKET_PROTOCOL } from "../auth";
import type { AppEnv } from "../env";
import { errorResponse, workspaceGone } from "../http";
import { makeLogger, makeMetrics } from "../telemetry";
import { EXPIRED, type Peer, SyncHub } from "./hub";
import { policyFrom } from "./policy";
import { migrate } from "./schema";
import { type Effect, type RunResult, WorkspaceStore } from "./store";

const DISPATCH_RETRY_MS = 2_000;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Change log and Recovered list are kept this long (architecture §8). */
const HISTORY_KEEP_MS = 30 * DAY_MS;
/** Key-value marker of a workspace whose account was deleted. All that is left of it. */
const GONE = "gone";
/** Answers erased in one call: each is a call to another object. */
const ERASE_BATCH = 300;
const ERASE_AT_ONCE = 25;
const PING = JSON.stringify({ type: "ping" });
const PONG = JSON.stringify({ type: "pong" });

/** Per-socket state that survives hibernation (max 16 KB). */
interface Attachment {
  userId: string;
  deviceId: string;
  traceId: string;
  ready: boolean;
  /** Token expiry (ms). The socket is closed on the first frame after it. */
  expiresAt: number;
  blocked?: boolean;
}

export interface Caller {
  userId: string;
  deviceId: string;
  workspaceId: string;
  traceparent: string | null;
  /** Token expiry (ms). Infinity for internal callers. */
  expiresAt: number;
  /** Blocked for abuse: may read, but gets no new answers. */
  blocked: boolean;
}

/** An answer someone reports, in our own copy of its words. */
export interface ReportedAnswer {
  model: string;
  servedBy: string | null;
  question: string;
  answer: string;
}

/**
 * One per workspace: the single writer that puts every change in order (architecture D2).
 * Devices connect with a hibernating socket; `push` is the HTTP fallback.
 */
export class WorkspaceObject extends DurableObject<AppEnv> {
  private readonly store: WorkspaceStore;
  private readonly log: Logger;
  private readonly hub: SyncHub;
  /** The account was deleted: refuse everyone and store nothing again. */
  private gone = false;

  constructor(ctx: DurableObjectState, env: AppEnv) {
    super(ctx, env);
    this.log = makeLogger(env, "workspace");
    this.store = new WorkspaceStore(
      ctx.storage.sql,
      (fn) => ctx.storage.transactionSync(fn),
      Date.now,
      policyFrom(env),
    );
    this.hub = new SyncHub({
      store: this.store,
      peers: () =>
        ctx.getWebSockets().flatMap((ws) => {
          const att = ws.deserializeAttachment() as Attachment | null;
          return att ? [socketPeer(ws, att)] : [];
        }),
      onEffects: (effects) => this.runEffects(effects),
      log: this.log,
      metrics: makeMetrics(env),
    });
    ctx.blockConcurrencyWhile(async () => {
      this.gone = (await ctx.storage.get<boolean>(GONE)) === true;
      if (!this.gone) migrate(ctx.storage.sql);
    });
    // Keep-alive pings are answered without waking the object.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG));
  }

  // ---- Socket ----

  override async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("Expected a WebSocket upgrade", { status: 426 });
    }
    if (this.gone) return errorResponse(workspaceGone());
    const caller = callerFrom(request);
    this.rememberWorkspaceId(caller.workspaceId);
    const trace = parseTraceparent(caller.traceparent) ?? newTraceContext();
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    this.ctx.acceptWebSocket(server, [`device:${caller.deviceId}`]);
    server.serializeAttachment({
      userId: caller.userId,
      deviceId: caller.deviceId,
      traceId: trace.traceId,
      ready: false,
      expiresAt: caller.expiresAt,
      blocked: caller.blocked,
    } satisfies Attachment);
    this.log.info("socket.opened", {
      traceId: trace.traceId,
      deviceId: caller.deviceId,
      sockets: this.ctx.getWebSockets().length,
    });
    return new Response(null, {
      status: 101,
      webSocket: client,
      headers: { "Sec-WebSocket-Protocol": SOCKET_PROTOCOL },
    });
  }

  override async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    const att = ws.deserializeAttachment() as Attachment | null;
    if (!att) return ws.close(1011, "missing state");
    if (this.gone) return socketPeer(ws, att).close(4401, "account deleted");
    const trace = childSpan({ traceId: att.traceId, spanId: "0".repeat(16) });
    try {
      this.hub.receive(socketPeer(ws, att), raw, trace);
    } catch (err) {
      this.log.error("socket.failed", { err, traceId: trace.traceId, deviceId: att.deviceId });
      send(ws, {
        type: "error",
        error: {
          code: "internal",
          message: "Something went wrong. Reconnecting.",
          retryable: true,
          action: "retry",
        },
      });
      ws.close(1011, "internal error");
    }
  }

  override async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    const att = ws.deserializeAttachment() as Attachment | null;
    this.log.info("socket.closed", { code, deviceId: att?.deviceId, traceId: att?.traceId });
  }

  override async webSocketError(ws: WebSocket, error: unknown): Promise<void> {
    const att = ws.deserializeAttachment() as Attachment | null;
    this.log.warn("socket.error", { err: error, deviceId: att?.deviceId, traceId: att?.traceId });
  }

  // ---- RPC from the Worker ----

  /** HTTP fallback for devices that can't hold a socket, such as a locked phone (§8). */
  async push(caller: Caller, ops: ClientOp[]): Promise<PushResult | null> {
    if (this.gone) return null;
    this.rememberWorkspaceId(caller.workspaceId);
    return this.hub.push(caller, ops, parseTraceparent(caller.traceparent) ?? newTraceContext());
  }

  /** Null when the account was deleted, as for `push`. */
  async snapshot(caller: Caller): Promise<Snapshot | null> {
    if (this.gone) return null;
    this.rememberWorkspaceId(caller.workspaceId);
    return this.store.snapshot();
  }

  /** Null when the account was deleted, as for `push`. */
  async allowance(caller: Caller): Promise<Allowance | null> {
    if (this.gone) return null;
    this.rememberWorkspaceId(caller.workspaceId);
    return this.store.allowance();
  }

  /** What today's answers cost, for the record a deleted account leaves. */
  async spentOn(day: string): Promise<number> {
    return this.gone ? 0 : this.store.spentOn(day);
  }

  /** Counts what an account this person deleted earlier in the day had spent. */
  async carrySpend(day: string, micros: number): Promise<void> {
    if (!this.gone) this.store.carrySpend(day, micros);
  }

  /** The answer a report names, or null if there is none with any words. */
  async reportedAnswer(runId: string): Promise<ReportedAnswer | null> {
    return this.gone ? null : this.store.reportedAnswer(runId);
  }

  /**
   * The account was deleted: erases every answer's own copy, then everything here. Call again
   * until `done`. Nothing is lost if a call fails: answers still to erase stay listed until
   * they are gone.
   */
  async erase(): Promise<{ done: boolean }> {
    const first = !this.gone;
    this.gone = true; // before anything is awaited, so no request can slip in between
    await this.ctx.storage.put(GONE, true);
    if (first) {
      await this.ctx.storage.deleteAlarm();
      for (const ws of this.ctx.getWebSockets()) {
        send(ws, EXPIRED); // the device asks for a new token and learns the account is gone
        ws.close(4401, "account deleted");
      }
    }
    if (!this.store.exists()) return { done: true };
    const runs = this.store.runIds(ERASE_BATCH);
    for (let i = 0; i < runs.length; i += ERASE_AT_ONCE) {
      const some = runs.slice(i, i + ERASE_AT_ONCE);
      await Promise.all(some.map((id) => this.env.RUN.getByName(id).purge()));
      this.store.forgetRuns(some);
    }
    if (this.store.runIds(1).length > 0) return { done: false };
    await this.ctx.storage.deleteAll();
    await this.ctx.storage.put(GONE, true);
    this.log.info("workspace.erased");
    return { done: true };
  }

  // ---- RPC from Run objects ----

  async runUpdate(runId: string, status: RunStatus): Promise<void> {
    if (this.gone) return;
    const change = this.store.updateRun(runId, status);
    if (change) this.hub.broadcast([change]);
  }

  async completeRun(runId: string, result: RunResult): Promise<void> {
    if (this.gone) return;
    const changes = this.store.completeRun(runId, result);
    if (changes.length > 0) {
      this.hub.broadcast(changes);
      this.log.info("run.saved", {
        runId,
        status: result.status,
        outputTokens: result.usage?.outputTokens,
      });
    }
  }

  // ---- Runs ----

  /**
   * One alarm does two jobs: retrying Run dispatch (every 2 s while any is pending; a timer is
   * set before the outside call so a crash can't lose it, §9) and daily housekeeping.
   */
  override async alarm(): Promise<void> {
    if (this.gone) return;
    await this.dispatchPending();
    this.housekeep();
    await this.scheduleAlarm();
  }

  private async dispatchPending(): Promise<void> {
    if (this.gone) return;
    const pending = this.store.undispatchedRuns();
    if (pending.length === 0) return;
    await this.ctx.storage.setAlarm(Date.now() + DISPATCH_RETRY_MS);
    const workspaceId = this.workspaceId();
    for (const run of pending) {
      const trace = parseTraceparent(run.trace) ?? newTraceContext();
      const log = this.log.child({ traceId: trace.traceId, runId: run.id, model: run.modelId });
      try {
        // Continuing ends the context with the earlier answer, which the model carries on from.
        const context = this.store.pathTo(run.continueMessageId ?? run.promptMessageId);
        const stub = this.env.RUN.getByName(run.id);
        await stub.start({
          runId: run.id,
          workspaceId,
          modelId: run.modelId,
          context,
          traceparent: formatTraceparent(childSpan(trace)),
        });
        // Erased while the call was in flight. `erase` told the Run object too, and one that
        // has been told never starts.
        if (this.gone) return;
        this.store.markDispatched(run.id);
        log.info("run.dispatched", {
          contextMessages: context.length,
          continues: run.continueMessageId !== null,
          beside: run.beside,
        });
        // Stopped or deleted while the call was in flight: the stop or purge may have reached
        // the Run object before it existed, so repeat it now.
        if (this.store.isThreadDeleted(run.threadId)) {
          await stub.purge();
          log.info("run.cancelled_after_dispatch", { reason: "deleted" });
        } else if (TERMINAL_RUN_STATUSES.has(this.store.findRun(run.id)?.status ?? "stopped")) {
          await stub.stop();
          log.info("run.cancelled_after_dispatch", { reason: "stopped" });
        }
      } catch (err) {
        log.warn("run.dispatch_failed", { err });
      }
      if (this.gone) return;
    }
    await this.scheduleAlarm();
  }

  private housekeep(): void {
    const next = Number(this.meta("next_housekeeping") ?? 0);
    if (Date.now() < next) return;
    const pruned = this.store.prune(HISTORY_KEEP_MS);
    this.setMeta("next_housekeeping", String(Date.now() + DAY_MS));
    this.log.info("workspace.housekept", pruned);
  }

  /** Dispatch retry if a Run is waiting, otherwise the next housekeeping time. */
  private async scheduleAlarm(): Promise<void> {
    if (this.gone) return;
    if (this.store.undispatchedRuns().length > 0) {
      await this.ctx.storage.setAlarm(Date.now() + DISPATCH_RETRY_MS);
      return;
    }
    let next = Number(this.meta("next_housekeeping") ?? 0);
    if (!next) {
      next = Date.now() + DAY_MS;
      this.setMeta("next_housekeeping", String(next));
    }
    await this.ctx.storage.setAlarm(next);
  }

  private async stopRun(runId: string): Promise<void> {
    if (this.gone) return;
    const run = this.store.findRun(runId);
    if (!run) return;
    if (run.status === "queued" && this.store.undispatchedRuns().some((r) => r.id === runId)) {
      this.store.markDispatched(runId);
      await this.completeRun(runId, { status: "stopped", parts: [] });
      return;
    }
    try {
      await this.env.RUN.getByName(runId).stop();
    } catch (err) {
      this.log.warn("run.stop_failed", { runId, err });
    }
  }

  /** The thread was deleted: the answer's stream goes too, so its text doesn't outlive it. */
  private async purgeRun(runId: string): Promise<void> {
    try {
      await this.env.RUN.getByName(runId).purge();
    } catch (err) {
      this.log.warn("run.purge_failed", { runId, err });
    }
    // A purged Run never reports back, so settle it here. No-op if it already finished.
    await this.completeRun(runId, { status: "stopped", parts: [], costUnknown: true });
  }

  // ---- helpers ----

  private meta(key: string): string | undefined {
    return this.ctx.storage.sql
      .exec<{ value: string }>("SELECT value FROM meta WHERE key = ?", key)
      .toArray()[0]?.value;
  }

  private setMeta(key: string, value: string): void {
    this.ctx.storage.sql.exec(
      "INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
      key,
      value,
    );
  }

  private runEffects(effects: Effect[]): void {
    for (const e of effects) {
      if (e.kind === "dispatchRun") this.ctx.waitUntil(this.dispatchPending());
      else if (e.kind === "stopRun") this.ctx.waitUntil(this.stopRun(e.runId));
      else this.ctx.waitUntil(this.purgeRun(e.runId));
    }
  }

  /** First contact also starts the housekeeping alarm. */
  private rememberWorkspaceId(id: string): void {
    if (!this.meta("workspace_id")) this.setMeta("workspace_id", id);
    this.ctx.waitUntil(this.ensureAlarm());
  }

  /** Workspaces created before housekeeping existed get their alarm on next contact. */
  private async ensureAlarm(): Promise<void> {
    if ((await this.ctx.storage.getAlarm()) === null) await this.scheduleAlarm();
  }

  private workspaceId(): string {
    const row = this.ctx.storage.sql
      .exec<{ value: string }>("SELECT value FROM meta WHERE key = 'workspace_id'")
      .toArray()[0];
    if (!row) throw new Error("workspace id not recorded");
    return row.value;
  }
}

function socketPeer(ws: WebSocket, att: Attachment): Peer {
  return {
    deviceId: att.deviceId,
    ready: att.ready,
    expiresAt: att.expiresAt ?? Number.POSITIVE_INFINITY,
    blocked: att.blocked ?? false,
    markReady: () => ws.serializeAttachment({ ...att, ready: true } satisfies Attachment),
    send: (msg) => send(ws, msg),
    close: (code, reason) => ws.close(code, reason),
  };
}

function send(ws: WebSocket, msg: ServerMessage): void {
  try {
    ws.send(JSON.stringify(msg));
  } catch {
    // Socket already closing.
  }
}

/** The Worker authenticates and passes the caller in internal headers; the object is not public. */
function callerFrom(request: Request): Caller {
  const h = request.headers;
  const userId = h.get("x-prism-user");
  const deviceId = h.get("x-prism-device");
  const workspaceId = h.get("x-prism-workspace");
  if (!userId || !deviceId || !workspaceId) throw new Error("caller headers missing");
  const exp = Number(h.get("x-prism-exp"));
  return {
    userId,
    deviceId,
    workspaceId,
    traceparent: h.get("traceparent"),
    expiresAt: Number.isFinite(exp) && exp > 0 ? exp : Number.POSITIVE_INFINITY,
    blocked: h.get("x-prism-blocked") === "1",
  };
}
