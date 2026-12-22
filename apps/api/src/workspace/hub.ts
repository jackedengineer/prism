import {
  formatTraceparent,
  type Logger,
  type Metrics,
  type TraceContext,
} from "@prism/observability";
import {
  type Change,
  ClientMessage,
  type ClientOp,
  type ErrorBody,
  PROTOCOL_VERSION,
  type PushResult,
  type ServerMessage,
} from "@prism/protocol";
import type { Effect, WorkspaceStore } from "./store";

const CATCH_UP_PAGE = 500;
const MAX_FRAME = 4_000_000;

/** One connected device, however it is connected. */
export interface Peer {
  readonly deviceId: string;
  readonly ready: boolean;
  /** When the token this connection was opened with expires, in ms. */
  readonly expiresAt: number;
  /** Blocked for abuse: may read, but gets no new answers. */
  readonly blocked?: boolean;
  markReady(): void;
  send(msg: ServerMessage): void;
  close(code: number, reason: string): void;
}

/** Whose changes these are, from their token. */
export type Sender = Pick<Peer, "deviceId" | "blocked">;

export interface HubDeps {
  store: WorkspaceStore;
  now?: () => number;
  peers: () => Peer[];
  onEffects: (effects: Effect[]) => void;
  log: Logger;
  metrics: Metrics;
}

/**
 * The sync protocol, independent of transport: hello and catch-up, pushes with acks and
 * rejections, and broadcasting changes. The Durable Object wires it to hibernating sockets;
 * tests run it in-process with the same store.
 */
/**
 * Sent before closing a socket whose token has expired. Idle sockets get no frames from the
 * server after expiry either: the next change sent to them closes them instead.
 */
export const EXPIRED: ServerMessage = {
  type: "error",
  error: {
    code: "unauthorized",
    message: "Your session expired. Reconnecting.",
    retryable: true,
    action: "sign_in",
  },
};

export class SyncHub {
  constructor(private readonly deps: HubDeps) {}

  /** Handles one frame from a device. Everything here is synchronous, so frames never interleave. */
  receive(peer: Peer, raw: string | ArrayBuffer, trace: TraceContext): void {
    const log = this.deps.log.child({
      traceId: trace.traceId,
      spanId: trace.spanId,
      entryPoint: "socket",
      deviceId: peer.deviceId,
    });
    if (this.expired(peer)) {
      log.info("socket.token_expired");
      peer.send(EXPIRED);
      peer.close(4401, "token expired");
      return;
    }
    let msg: ClientMessage;
    try {
      if (typeof raw !== "string" || raw.length > MAX_FRAME) throw new Error("bad frame");
      msg = ClientMessage.parse(JSON.parse(raw));
    } catch {
      log.warn("socket.bad_message");
      peer.send({
        type: "error",
        error: { code: "bad_request", message: "That message couldn't be read.", retryable: false },
      });
      return;
    }
    switch (msg.type) {
      case "hello":
        this.hello(peer, msg, log);
        return;
      case "push": {
        if (!peer.ready) {
          peer.send({
            type: "error",
            error: { code: "bad_request", message: "Say hello first.", retryable: false },
          });
          return;
        }
        for (const op of msg.ops) {
          const r = this.apply(op, peer, formatTraceparent(trace), log, "socket");
          peer.send(
            r.ok
              ? { type: "ack", opId: op.opId, seq: r.seq }
              : { type: "reject", opId: op.opId, error: r.error },
          );
        }
        return;
      }
      case "ping":
        peer.send({ type: "pong" });
        return;
    }
  }

  /** HTTP fallback for devices that can't hold a socket, such as a locked phone (§8). */
  push(from: Sender, ops: ClientOp[], trace: TraceContext): PushResult {
    const log = this.deps.log.child({
      traceId: trace.traceId,
      entryPoint: "http",
      deviceId: from.deviceId,
    });
    return {
      results: ops.map((op) => {
        const r = this.apply(op, from, formatTraceparent(trace), log, "http");
        return r.ok
          ? { opId: op.opId, ok: true as const, seq: r.seq }
          : { opId: op.opId, ok: false as const, error: r.error };
      }),
    };
  }

  broadcast(changes: Change[]): void {
    if (changes.length === 0) return;
    const msg: ServerMessage = { type: "changes", changes, caughtUp: true };
    for (const p of this.deps.peers()) {
      if (!p.ready) continue;
      if (this.expired(p)) {
        p.send(EXPIRED);
        p.close(4401, "token expired");
      } else p.send(msg);
    }
  }

  private expired(peer: Peer): boolean {
    return (this.deps.now ?? Date.now)() >= peer.expiresAt;
  }

  private hello(peer: Peer, msg: Extract<ClientMessage, { type: "hello" }>, log: Logger): void {
    const { store } = this.deps;
    if (msg.protocol !== PROTOCOL_VERSION) {
      peer.send({
        type: "error",
        error: {
          code: "unsupported_protocol",
          message: "Please update the app to keep syncing.",
          retryable: false,
          action: "update_app",
        },
      });
      peer.close(4000, "unsupported protocol");
      return;
    }
    const epoch = store.epoch();
    const head = store.headSeq();
    const reason =
      msg.epoch !== epoch
        ? "restored"
        : msg.lastSeq > head
          ? "unknown_position"
          : msg.lastSeq === 0 && head > 0
            ? "new_device"
            : msg.lastSeq < store.logFloor()
              ? "too_far_behind"
              : null;
    if (reason) {
      log.warn("sync.reset", { reason, clientEpoch: msg.epoch, epoch });
      peer.send({ type: "reset", epoch, reason });
      return;
    }
    peer.send({ type: "welcome", epoch, headSeq: head, models: store.models() });
    let after = msg.lastSeq;
    let pages = 0;
    for (;;) {
      const changes = store.changesAfter(after, CATCH_UP_PAGE);
      const last = changes.at(-1);
      const caughtUp = !last || last.seq >= head;
      // The last page always goes out, even if empty, so the device knows it is up to date.
      if (changes.length > 0 || caughtUp) peer.send({ type: "changes", changes, caughtUp });
      pages++;
      if (caughtUp || !last) break;
      after = last.seq;
    }
    peer.markReady();
    log.info("sync.caught_up", { fromSeq: msg.lastSeq, headSeq: head, pages });
  }

  private apply(
    op: ClientOp,
    from: Sender,
    traceparent: string,
    log: Logger,
    entry: "socket" | "http",
  ): { ok: true; seq: number } | { ok: false; error: ErrorBody } {
    const started = performance.now();
    if (op.deviceId !== from.deviceId) {
      log.warn("sync.rejected", { opId: op.opId, type: op.type, code: "forbidden" });
      return {
        ok: false,
        error: {
          code: "forbidden",
          message: "That change came from another device.",
          retryable: false,
        },
      };
    }
    const r = this.deps.store.apply(op, traceparent, from.blocked ?? false);
    const durationMs = performance.now() - started;
    this.deps.metrics.record(
      "sync_apply",
      { type: op.type, outcome: r.ok ? "ok" : r.error.code, entry },
      { durationMs },
    );
    if (!r.ok) {
      if (r.cause) log.error("sync.apply_failed", { opId: op.opId, type: op.type, err: r.cause });
      else
        log.info("sync.rejected", { opId: op.opId, type: op.type, code: r.error.code, durationMs });
      return { ok: false, error: r.error };
    }
    log.debug("sync.applied", {
      opId: op.opId,
      type: op.type,
      seq: r.seq,
      duplicate: r.changes.length === 0,
      durationMs,
    });
    if (r.refused && op.type === "run.start") {
      log.info("run.refused", { runId: op.runId, model: op.modelId, reason: r.refused });
      this.deps.metrics.record("run_refused", { model: op.modelId, reason: r.refused });
    }
    this.broadcast(r.changes);
    if (r.effects.length > 0) this.deps.onEffects(r.effects);
    return { ok: true, seq: r.seq };
  }
}
