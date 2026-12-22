import { DurableObject } from "cloudflare:workers";
import { companyOf } from "@prism/models";
import { type Logger, type Metrics, newTraceContext, parseTraceparent } from "@prism/observability";
import {
  type Message,
  type MessagePart,
  type RunEvent,
  type RunStatus,
  TERMINAL_RUN_STATUSES,
  type Usage,
} from "@prism/protocol";
import type { AppEnv } from "../env";
import { makeLogger, makeMetrics } from "../telemetry";
import { AnthropicProvider } from "./anthropic";
import { failureMessage, NEEDS_US } from "./failures";
import { type Provider, ProviderError, textOf } from "./provider";
import { SimProvider } from "./sim";

const FLUSH_MS = 50;
const REPORT_RETRY_MS = 5_000;
const HEARTBEAT_MS = 15_000;
/** After the answer is saved in the workspace, its stream is kept this long for late readers. */
const KEEP_AFTER_REPORT_MS = 60 * 60 * 1000;
/** Key-value marker left by forget(). */
const GONE = "gone";

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS run (
    id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, model_id TEXT NOT NULL,
    status TEXT NOT NULL, provider_called INTEGER NOT NULL DEFAULT 0,
    stop_requested INTEGER NOT NULL DEFAULT 0, reported INTEGER NOT NULL DEFAULT 0,
    context TEXT NOT NULL, trace TEXT NOT NULL, error TEXT, usage TEXT,
    created_at INTEGER NOT NULL, first_text_at INTEGER
  );
  CREATE TABLE IF NOT EXISTS events (offset INTEGER PRIMARY KEY, event TEXT NOT NULL);
`;

export interface StartArgs {
  runId: string;
  workspaceId: string;
  modelId: string;
  context: Message[];
  traceparent: string;
}

interface RunRow {
  id: string;
  workspace_id: string;
  model_id: string;
  status: RunStatus;
  provider_called: number;
  stop_requested: number;
  reported: number;
  context: string;
  trace: string;
  error: string | null;
  usage: string | null;
  created_at: number;
  first_text_at: number | null;
  [key: string]: SqlStorageValue;
}

/**
 * One per answer (architecture D3). Calls the model, stores every event with an offset as it
 * arrives, and serves the stream to any device, resumable from any offset.
 */
export class RunObject extends DurableObject<AppEnv> {
  private readonly log: Logger;
  private readonly metrics: Metrics;
  private readonly listeners = new Set<WritableStreamDefaultWriter<Uint8Array>>();
  private abort: AbortController | null = null;
  /** Set by purge(): an execution still unwinding must not write anything. */
  private purged = false;
  private heartbeat: ReturnType<typeof setInterval> | null = null;

  constructor(ctx: DurableObjectState, env: AppEnv) {
    super(ctx, env);
    this.log = makeLogger(env, "run");
    this.metrics = makeMetrics(env);
    // Tables are made in start(), so reading an unknown run id stores nothing.
  }

  // ---- RPC ----

  /**
   * Idempotent. A repeat start for a finished run reports the answer again: the workspace asks
   * again only when it lost the result, for example after a restore.
   */
  async start(args: StartArgs): Promise<void> {
    // A purged or cleaned-up run never starts again: that would call the provider twice.
    if (await this.ctx.storage.get<boolean>(GONE)) return;
    const existing = this.row();
    if (existing) {
      if (existing.workspace_id !== args.workspaceId)
        throw new Error("run belongs to another workspace");
      if (TERMINAL_RUN_STATUSES.has(existing.status)) await this.report(existing);
      return;
    }
    this.ctx.storage.sql.exec(SCHEMA);
    this.ctx.storage.sql.exec(
      `INSERT INTO run (id, workspace_id, model_id, status, context, trace, created_at)
       VALUES (?, ?, ?, 'queued', ?, ?, ?)`,
      args.runId,
      args.workspaceId,
      args.modelId,
      JSON.stringify(args.context),
      args.traceparent,
      Date.now(),
    );
    // Work happens in the alarm, so a restart re-enters it and can tell what already happened.
    await this.ctx.storage.setAlarm(Date.now());
  }

  async stop(): Promise<void> {
    const run = this.row();
    if (!run || TERMINAL_RUN_STATUSES.has(run.status)) return;
    this.ctx.storage.sql.exec("UPDATE run SET stop_requested = 1");
    if (this.abort) this.abort.abort(new StopRequested());
    else if (!run.provider_called) await this.finish(run, "stopped");
  }

  /** The thread was deleted: forget everything, including text not yet saved anywhere else. */
  async purge(): Promise<void> {
    this.purged = true;
    this.abort?.abort(new StopRequested());
    for (const w of this.listeners) void w.close().catch(() => {});
    this.listeners.clear();
    this.stopHeartbeat();
    await this.forget();
  }

  /** Deletes everything but a marker, so a late or repeated start() can't run it again. */
  private async forget(): Promise<void> {
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    await this.ctx.storage.put(GONE, true);
  }

  // ---- Reading the stream ----

  override async fetch(request: Request): Promise<Response> {
    const run = this.row();
    const allowed = (request.headers.get("x-prism-workspaces") ?? "").split(",");
    if (!run || !allowed.includes(run.workspace_id)) {
      return Response.json(
        { error: { code: "not_found", message: "That answer doesn't exist.", retryable: false } },
        { status: 404 },
      );
    }
    const url = new URL(request.url);
    const lastEventId = request.headers.get("Last-Event-ID");
    // A browser reconnecting sends Last-Event-ID but repeats the original URL, so the later wins.
    const fromUrl = Math.floor(Number(url.searchParams.get("offset")) || 0);
    const fromHeader = lastEventId ? Math.floor(Number(lastEventId) + 1) || 0 : 0;
    const from = Math.max(0, fromUrl, fromHeader);

    const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
    const writer = writable.getWriter();
    // Everything below is synchronous, so no event can be appended between replay and subscribe.
    for (const e of this.eventsFrom(from)) void writer.write(encodeEvent(e));
    if (TERMINAL_RUN_STATUSES.has(run.status)) {
      void writer.close();
    } else {
      this.listeners.add(writer);
      this.startHeartbeat();
      writer.closed.catch(() => this.listeners.delete(writer));
    }
    return new Response(readable, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Accel-Buffering": "no",
      },
    });
  }

  // ---- Lifecycle ----

  override async alarm(): Promise<void> {
    const run = this.row();
    if (!run) return;
    if (TERMINAL_RUN_STATUSES.has(run.status)) {
      if (!run.reported) await this.report(run);
      else await this.forget(); // Saved in the workspace an hour ago.
      return;
    }
    if (run.provider_called) {
      // We restarted after calling the provider. Calling again could bill twice, so stop here (§9).
      this.logFor(run).warn("run.interrupted_by_restart");
      await this.finish(run, "interrupted", "This answer stopped early.");
      return;
    }
    if (run.stop_requested) {
      await this.finish(run, "stopped");
      return;
    }
    await this.execute(run);
  }

  private async execute(run: RunRow): Promise<void> {
    const log = this.logFor(run);
    const started = Date.now();
    // Recorded before the call, so a restart knows the provider may have been billed.
    this.ctx.storage.sql.exec("UPDATE run SET provider_called = 1, status = 'running'");
    this.append({ type: "status", status: "running" });
    void this.notifyWorkspace(run, (ws) => ws.runUpdate(run.id, "running"));
    log.info("run.started", { queuedMs: started - run.created_at });

    const controller = new AbortController();
    this.abort = controller;
    const stallMs = Number(this.env.RUN_STALL_MS ?? 60_000);
    const maxMs = Number(this.env.RUN_MAX_MS ?? 600_000);
    const total = setTimeout(() => controller.abort(new TimedOut("max")), maxMs);
    let idle = setTimeout(() => controller.abort(new TimedOut("stall")), stallMs);
    let buffer = "";
    let flushTimer: ReturnType<typeof setTimeout> | null = null;
    const flush = () => {
      if (flushTimer) clearTimeout(flushTimer);
      flushTimer = null;
      if (!buffer) return;
      this.append({ type: "text", text: buffer });
      buffer = "";
    };
    // The cost so far. A stopped or cut-off answer is still charged for what was written.
    let usage: Usage | undefined;
    let sawText = false;
    const settle = async (status: RunStatus, error?: string) => {
      if (usage) this.append({ type: "usage", usage });
      await this.finish(this.mustRow(), status, error, usage);
    };
    // Text carried over from an earlier answer: shown and saved, but neither new nor charged.
    let carried = "";
    try {
      const context = JSON.parse(run.context) as Message[];
      carried = continuedText(context);
      if (carried) this.append({ type: "text", text: carried });
      for await (const ev of this.provider(run.model_id).stream({
        modelId: run.model_id,
        messages: context,
        signal: controller.signal,
      })) {
        clearTimeout(idle);
        idle = setTimeout(() => controller.abort(new TimedOut("stall")), stallMs);
        if (ev.type === "text") {
          if (this.purged) break;
          if (!sawText) {
            sawText = true;
            this.ctx.storage.sql.exec("UPDATE run SET first_text_at = ?", Date.now());
            this.metrics.record(
              "run_first_text",
              { model: run.model_id },
              { ms: Date.now() - started },
            );
          }
          buffer += ev.text;
          flushTimer ??= setTimeout(flush, FLUSH_MS);
        } else {
          usage = ev.usage;
        }
      }
      flush();
      if (this.purged) return;
      await settle("done");
    } catch (err) {
      flush();
      if (this.purged) return; // Thread deleted: the workspace has already settled this run.
      const reason = controller.signal.reason;
      if (reason instanceof StopRequested) {
        await settle("stopped");
      } else if (reason instanceof TimedOut) {
        log.warn("run.timed_out", { kind: reason.kind });
        await settle("interrupted", "This answer stopped early.");
      } else if (err instanceof ProviderError) {
        this.metrics.record("run_provider_error", { model: run.model_id, kind: err.kind });
        // Logged as an error, which alerts us, only when waiting won't fix it.
        log[NEEDS_US.has(err.kind) ? "error" : "warn"]("run.provider_error", {
          err,
          kind: err.kind,
          status: err.status,
          code: err.code,
          sawText,
          retryable: err.retryable,
        });
        if (err.kind === "refused") {
          this.dropText();
          await settle("blocked", failureMessage(err.kind, run.model_id));
        } else if (sawText || carried) await settle("interrupted", "This answer stopped early.");
        else await settle("failed", failureMessage(err.kind, run.model_id));
      } else {
        log.error("run.crashed", { err });
        await settle(
          sawText || carried ? "interrupted" : "failed",
          "Something went wrong with this answer.",
        );
      }
    } finally {
      clearTimeout(total);
      clearTimeout(idle);
      if (flushTimer) clearTimeout(flushTimer);
      this.abort = null;
    }
  }

  private async finish(
    run: RunRow,
    status: RunStatus,
    error?: string,
    usage?: Usage,
  ): Promise<void> {
    if (this.purged || TERMINAL_RUN_STATUSES.has(this.mustRow().status)) return;
    this.ctx.storage.sql.exec(
      "UPDATE run SET status = ?, error = ?, usage = ?",
      status,
      error ?? null,
      usage ? JSON.stringify(usage) : null,
    );
    if (error) this.append({ type: "error", message: error, retryable: status !== "blocked" });
    this.append({ type: "done", status });
    for (const w of this.listeners) void w.close().catch(() => {});
    this.listeners.clear();
    this.stopHeartbeat();
    const log = this.logFor(run);
    const durationMs = Date.now() - run.created_at;
    this.metrics.record(
      "run_finished",
      { model: run.model_id, status },
      {
        durationMs,
        outputTokens: usage?.outputTokens ?? 0,
        costMicros: usage?.costMicros ?? 0,
      },
    );
    log.info("run.finished", {
      status,
      durationMs,
      outputTokens: usage?.outputTokens,
      costMicros: usage?.costMicros,
      servedBy: usage?.servedBy,
    });
    await this.report(this.mustRow());
  }

  /** Saves the answer in the workspace. Retried on a timer until it succeeds (§9). */
  private async report(run: RunRow): Promise<void> {
    const text = this.eventsFrom(0)
      .filter((e): e is Extract<RunEvent, { type: "text" }> => e.type === "text")
      .map((e) => e.text)
      .join("");
    const parts: MessagePart[] = text ? [{ type: "text", text }] : [];
    const usage = run.usage ? (JSON.parse(run.usage) as Usage) : undefined;
    const ok = await this.notifyWorkspace(run, (ws) =>
      ws.completeRun(run.id, {
        status: run.status,
        parts,
        ...(usage ? { usage } : {}),
        ...(run.error ? { error: run.error } : {}),
      }),
    );
    // The thread may have been deleted while we waited: purge() has already removed this run.
    if (this.purged) return;
    if (ok) {
      this.ctx.storage.sql.exec("UPDATE run SET reported = 1");
      await this.ctx.storage.setAlarm(Date.now() + KEEP_AFTER_REPORT_MS);
    } else {
      await this.ctx.storage.setAlarm(Date.now() + REPORT_RETRY_MS);
    }
  }

  private async notifyWorkspace(
    run: RunRow,
    call: (ws: DurableObjectStub<import("../workspace/object").WorkspaceObject>) => Promise<void>,
  ): Promise<boolean> {
    try {
      await call(this.env.WORKSPACE.getByName(run.workspace_id));
      return true;
    } catch (err) {
      this.logFor(run).warn("run.workspace_unreachable", { err });
      return false;
    }
  }

  // ---- helpers ----

  private provider(modelId: string): Provider {
    switch (companyOf(modelId)?.id) {
      case "anthropic":
        return new AnthropicProvider({
          apiKey: this.env.ANTHROPIC_API_KEY,
          baseURL: this.env.ANTHROPIC_BASE_URL,
        });
      default:
        return new SimProvider(Number(this.env.SIM_TOKEN_DELAY_MS ?? 30));
    }
  }

  /**
   * Removes what a declined answer had written so far, so nobody reads it later. The events
   * keep their places, because devices resume by position.
   */
  private dropText(): void {
    for (const e of this.eventsFrom(0)) {
      if (e.type !== "text") continue;
      this.ctx.storage.sql.exec(
        "UPDATE events SET event = ? WHERE offset = ?",
        JSON.stringify({ ...e, text: "" }),
        e.offset,
      );
    }
  }

  private append(e: NewEvent): void {
    if (this.purged) return;
    const offset = this.ctx.storage.sql
      .exec<{ n: number }>("SELECT COUNT(*) AS n FROM events")
      .one().n;
    const event = { ...e, offset } as RunEvent;
    this.ctx.storage.sql.exec(
      "INSERT INTO events (offset, event) VALUES (?, ?)",
      offset,
      JSON.stringify(event),
    );
    const chunk = encodeEvent(event);
    for (const w of this.listeners) {
      w.write(chunk).catch(() => this.listeners.delete(w));
    }
  }

  private eventsFrom(offset: number): RunEvent[] {
    return this.ctx.storage.sql
      .exec<{ event: string }>("SELECT event FROM events WHERE offset >= ? ORDER BY offset", offset)
      .toArray()
      .map((r) => JSON.parse(r.event) as RunEvent);
  }

  private row(): RunRow | null {
    const exists = this.ctx.storage.sql
      .exec("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'run'")
      .toArray().length;
    if (!exists) return null;
    return this.ctx.storage.sql.exec<RunRow>("SELECT * FROM run").toArray()[0] ?? null;
  }

  private mustRow(): RunRow {
    const r = this.row();
    if (!r) throw new Error("run row missing");
    return r;
  }

  private logFor(run: RunRow): Logger {
    const trace = parseTraceparent(run.trace) ?? newTraceContext();
    return this.log.child({ traceId: trace.traceId, runId: run.id, model: run.model_id });
  }

  private startHeartbeat(): void {
    this.heartbeat ??= setInterval(() => {
      const ping = new TextEncoder().encode(":\n\n");
      for (const w of this.listeners) w.write(ping).catch(() => this.listeners.delete(w));
      if (this.listeners.size === 0) this.stopHeartbeat();
    }, HEARTBEAT_MS);
  }

  private stopHeartbeat(): void {
    if (this.heartbeat) clearInterval(this.heartbeat);
    this.heartbeat = null;
  }
}

class StopRequested extends Error {
  constructor() {
    super("stop requested");
  }
}
class TimedOut extends Error {
  constructor(readonly kind: "stall" | "max") {
    super(`timed out: ${kind}`);
  }
}

/** A run event before it has an offset. */
type NewEvent = RunEvent extends infer E ? (E extends RunEvent ? Omit<E, "offset"> : never) : never;

const encoder = new TextEncoder();
function encodeEvent(e: RunEvent): Uint8Array {
  return encoder.encode(`id: ${e.offset}\nevent: run\ndata: ${JSON.stringify(e)}\n\n`);
}

/** The text of the answer being continued: the context ends with it when there is one. */
function continuedText(context: Message[]): string {
  const last = context.at(-1);
  if (last?.role !== "assistant") return "";
  return textOf(last);
}
