import { DurableObject } from "cloudflare:workers";
import {
  childSpan,
  formatTraceparent,
  type Logger,
  newTraceContext,
  parseTraceparent,
} from "@prism/observability";
import type {
  ClientOp,
  MessagePart,
  PushResult,
  RunStatus,
  ServerMessage,
  Snapshot,
  Usage,
} from "@prism/protocol";
import { SOCKET_PROTOCOL } from "../auth";
import type { AppEnv } from "../env";
import { makeLogger, makeMetrics } from "../telemetry";
import { type Peer, SyncHub } from "./hub";
import { migrate } from "./schema";
import { type Effect, WorkspaceStore } from "./store";

const DISPATCH_RETRY_MS = 2_000;
const PING = JSON.stringify({ type: "ping" });
const PONG = JSON.stringify({ type: "pong" });

/** Per-socket state that survives hibernation (max 16 KB). */
interface Attachment {
  userId: string;
  deviceId: string;
  traceId: string;
  ready: boolean;
}

export interface Caller {
  userId: string;
  deviceId: string;
  workspaceId: string;
  traceparent: string | null;
}

/**
 * One per workspace: the single writer that puts every change in order (architecture D2).
 * Devices connect with a hibernating socket; `push` is the HTTP fallback.
 */
export class WorkspaceObject extends DurableObject<AppEnv> {
  private readonly store: WorkspaceStore;
  private readonly log: Logger;
  private readonly hub: SyncHub;

  constructor(ctx: DurableObjectState, env: AppEnv) {
    super(ctx, env);
    this.log = makeLogger(env, "workspace");
    this.store = new WorkspaceStore(ctx.storage.sql, (fn) => ctx.storage.transactionSync(fn));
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
      migrate(ctx.storage.sql);
    });
    // Keep-alive pings are answered without waking the object.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG));
  }

  // ---- Socket ----

  override async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("Expected a WebSocket upgrade", { status: 426 });
    }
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
  async push(caller: Caller, ops: ClientOp[]): Promise<PushResult> {
    this.rememberWorkspaceId(caller.workspaceId);
    return this.hub.push(
      caller.deviceId,
      ops,
      parseTraceparent(caller.traceparent) ?? newTraceContext(),
    );
  }

  async snapshot(caller: Caller): Promise<Snapshot> {
    this.rememberWorkspaceId(caller.workspaceId);
    return this.store.snapshot();
  }

  // ---- RPC from Run objects ----

  async runUpdate(runId: string, status: RunStatus): Promise<void> {
    const change = this.store.updateRun(runId, status);
    if (change) this.hub.broadcast([change]);
  }

  async completeRun(
    runId: string,
    result: { status: RunStatus; parts: MessagePart[]; usage?: Usage; error?: string },
  ): Promise<void> {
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

  /** Starting a Run is an outside call: a timer is set first so a crash can't lose it (§9). */
  override async alarm(): Promise<void> {
    await this.dispatchPending();
  }

  private async dispatchPending(): Promise<void> {
    const pending = this.store.undispatchedRuns();
    if (pending.length === 0) return;
    await this.ctx.storage.setAlarm(Date.now() + DISPATCH_RETRY_MS);
    const workspaceId = this.workspaceId();
    for (const run of pending) {
      const trace = parseTraceparent(run.trace) ?? newTraceContext();
      const log = this.log.child({ traceId: trace.traceId, runId: run.id, model: run.modelId });
      try {
        const context = this.store.pathTo(run.promptMessageId);
        await this.env.RUN.getByName(run.id).start({
          runId: run.id,
          workspaceId,
          modelId: run.modelId,
          context,
          traceparent: formatTraceparent(childSpan(trace)),
        });
        this.store.markDispatched(run.id);
        log.info("run.dispatched", { contextMessages: context.length });
      } catch (err) {
        log.warn("run.dispatch_failed", { err });
      }
    }
    if (this.store.undispatchedRuns().length === 0) await this.ctx.storage.deleteAlarm();
  }

  private async stopRun(runId: string): Promise<void> {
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

  // ---- helpers ----

  private runEffects(effects: Effect[]): void {
    for (const e of effects) {
      if (e.kind === "dispatchRun") this.ctx.waitUntil(this.dispatchPending());
      else this.ctx.waitUntil(this.stopRun(e.runId));
    }
  }

  private rememberWorkspaceId(id: string): void {
    this.ctx.storage.sql.exec(
      "INSERT OR IGNORE INTO meta (key, value) VALUES ('workspace_id', ?)",
      id,
    );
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
  return { userId, deviceId, workspaceId, traceparent: h.get("traceparent") };
}
