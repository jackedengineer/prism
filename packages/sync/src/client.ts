import {
  type ClientOp,
  type ErrorBody,
  MAX_OPS_PER_PUSH,
  PROTOCOL_VERSION,
  ServerMessage,
  type Snapshot,
} from "@prism/protocol";
import { backoffDelay } from "./backoff";
import { GapError, type LocalStore } from "./store";

export interface Connection {
  send(text: string): void;
  close(code?: number, reason?: string): void;
}

export interface ConnectionHandlers {
  onOpen(): void;
  onMessage(text: string): void;
  onClose(code: number, reason: string): void;
}

/** Opens a socket to the workspace. Implemented with WebSocket in apps, and in-process in tests. */
export type Transport = (handlers: ConnectionHandlers) => Connection;

export type SyncStatus = "offline" | "connecting" | "catching_up" | "live" | "stopped";

export type SyncEvent =
  | { type: "status"; status: SyncStatus }
  /** Local data changed; screens should re-read. */
  | { type: "changed" }
  /** The server refused a change. Explain it and offer to copy the text (§8). */
  | { type: "rejected"; op: ClientOp; error: ErrorBody }
  /** Syncing can't continue, for example the app is too old. */
  | { type: "fatal"; error: ErrorBody };

export interface SyncLog {
  info(event: string, fields?: Record<string, unknown>): void;
  warn(event: string, fields?: Record<string, unknown>): void;
}

export interface SyncClientOptions {
  store: LocalStore;
  transport: Transport;
  fetchSnapshot: () => Promise<Snapshot>;
  log?: SyncLog;
  random?: () => number;
  now?: () => number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
  heartbeatMs?: number;
  /** Reconnect if nothing arrives for this long. */
  silenceMs?: number;
  /**
   * The server refused the token as expired. The app drops its cached token here, so the
   * reconnect asks for a new one even when this device's clock thinks the old one is valid.
   */
  onTokenRefused?: () => void;
}

/**
 * Keeps one device's copy in step with the server: sends the outbox in order, applies
 * confirmed changes, catches up after reconnecting and starts over from a fresh copy
 * when the server asks. All incoming work is processed one message at a time.
 */
export class SyncClient {
  private conn: Connection | null = null;
  private status: SyncStatus = "offline";
  private attempt = 0;
  private retryTimer: unknown = null;
  private heartbeatTimer: unknown = null;
  private lastHeard = 0;
  private sentThisConnection = new Set<string>();
  private queue: Promise<void> = Promise.resolve();
  private listeners = new Set<(e: SyncEvent) => void>();
  private stopped = true;
  private generation = 0;

  private readonly random: () => number;
  private readonly now: () => number;
  private readonly setTimer: (fn: () => void, ms: number) => unknown;
  private readonly clearTimer: (handle: unknown) => void;

  constructor(private readonly opts: SyncClientOptions) {
    this.random = opts.random ?? Math.random;
    this.now = opts.now ?? Date.now;
    this.setTimer = opts.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
    this.clearTimer = opts.clearTimer ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>));
  }

  subscribe(fn: (e: SyncEvent) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  get currentStatus(): SyncStatus {
    return this.status;
  }

  start(): void {
    if (!this.stopped) return;
    this.stopped = false;
    this.connect();
  }

  stop(): void {
    this.stopped = true;
    this.clearTimers();
    this.conn?.close(1000, "stopped");
    this.conn = null;
    this.setStatus("stopped");
  }

  /** Saves a change locally, shows it at once, and sends it when possible. */
  /** Saves one user action's changes together, then shows them and sends them. */
  async mutate(...ops: ClientOp[]): Promise<void> {
    await this.opts.store.enqueue(...ops);
    this.emit({ type: "changed" });
    this.enqueueWork(() => this.flush());
  }

  /**
   * Sends whatever is waiting in the outbox. For changes written to the shared database by
   * another tab, which has no connection of its own.
   */
  kick(): void {
    this.emit({ type: "changed" });
    this.enqueueWork(() => this.flush());
  }

  /** Resolves when all queued incoming work has been processed. For tests and shutdown. */
  idle(): Promise<void> {
    return this.queue;
  }

  // ---- connection ----

  private connect(): void {
    if (this.stopped) return;
    const gen = ++this.generation;
    this.sentThisConnection = new Set();
    this.setStatus("connecting");
    const isCurrent = () => gen === this.generation && !this.stopped;
    this.conn = this.opts.transport({
      onOpen: () => {
        if (!isCurrent()) return;
        this.lastHeard = this.now();
        this.startHeartbeat();
        this.enqueueWork(() => this.sendHello());
      },
      onMessage: (text) => {
        if (!isCurrent()) return;
        this.lastHeard = this.now();
        this.enqueueWork(() => this.handle(text));
      },
      onClose: (code, reason) => {
        if (!isCurrent()) return;
        this.opts.log?.info("sync.disconnected", { code, reason });
        this.conn = null;
        this.scheduleReconnect();
      },
    });
  }

  private scheduleReconnect(): void {
    this.clearTimers();
    if (this.stopped) return;
    this.setStatus("offline");
    const delay = backoffDelay(this.attempt++, this.random);
    this.retryTimer = this.setTimer(() => this.connect(), delay);
  }

  /** Drops the current connection and connects again at once (after a gap, or a dead socket). */
  private reconnectNow(reason: string): void {
    this.opts.log?.warn("sync.reconnecting", { reason });
    this.generation++;
    this.conn?.close(4001, reason);
    this.conn = null;
    this.clearTimers();
    this.connect();
  }

  private startHeartbeat(): void {
    const every = this.opts.heartbeatMs ?? 25_000;
    const silence = this.opts.silenceMs ?? 60_000;
    const tick = () => {
      if (!this.conn) return;
      if (this.now() - this.lastHeard > silence) return this.reconnectNow("silent");
      this.sendRaw({ type: "ping" });
      this.heartbeatTimer = this.setTimer(tick, every);
    };
    this.heartbeatTimer = this.setTimer(tick, every);
  }

  private clearTimers(): void {
    if (this.retryTimer !== null) this.clearTimer(this.retryTimer);
    if (this.heartbeatTimer !== null) this.clearTimer(this.heartbeatTimer);
    this.retryTimer = null;
    this.heartbeatTimer = null;
  }

  // ---- protocol ----

  private async sendHello(): Promise<void> {
    const { lastSeq, epoch } = await this.opts.store.position();
    this.setStatus("catching_up");
    this.sendRaw({ type: "hello", protocol: PROTOCOL_VERSION, lastSeq, epoch });
  }

  private async handle(text: string): Promise<void> {
    let msg: ServerMessage;
    try {
      msg = ServerMessage.parse(JSON.parse(text));
    } catch {
      this.opts.log?.warn("sync.bad_frame");
      return;
    }
    switch (msg.type) {
      case "welcome":
        if (msg.models && (await this.opts.store.setModels(msg.models)))
          this.emit({ type: "changed" });
        return;
      case "pong":
        return;
      case "ack": {
        // An ack for a change this device already holds means the server had it before (a
        // repeat). No new change will arrive to clear it, so clear it here.
        const { lastSeq } = await this.opts.store.position();
        if (msg.seq <= lastSeq) {
          await this.opts.store.drop(msg.opId);
          this.emit({ type: "changed" });
        }
        return;
      }
      case "changes": {
        try {
          const applied = await this.opts.store.applyConfirmed(msg.changes);
          if (applied > 0) this.emit({ type: "changed" });
        } catch (err) {
          if (err instanceof GapError) return this.reconnectNow("gap");
          throw err;
        }
        if (msg.caughtUp && this.status !== "live") {
          this.attempt = 0;
          this.setStatus("live");
          await this.flush();
        }
        return;
      }
      case "reject": {
        const op = (await this.opts.store.pending()).find((o) => o.opId === msg.opId);
        await this.opts.store.drop(msg.opId);
        this.opts.log?.warn("sync.change_rejected", { opId: msg.opId, code: msg.error.code });
        if (op) this.emit({ type: "rejected", op, error: msg.error });
        this.emit({ type: "changed" });
        return;
      }
      case "reset": {
        this.opts.log?.warn("sync.reset", { reason: msg.reason });
        const snap = await this.opts.fetchSnapshot();
        await this.opts.store.loadSnapshot(snap);
        this.emit({ type: "changed" });
        this.sentThisConnection = new Set();
        await this.sendHello();
        return;
      }
      case "error": {
        // An expired token is retryable: the next connection asks getToken for a fresh one.
        if (msg.error.code === "unauthorized" && msg.error.retryable) {
          this.opts.log?.info("sync.token_expired", {});
          this.opts.onTokenRefused?.();
          this.reconnectNow("token_expired");
          return;
        }
        if (msg.error.code === "unsupported_protocol" || msg.error.code === "unauthorized") {
          this.emit({ type: "fatal", error: msg.error });
          this.stop();
          return;
        }
        this.opts.log?.warn("sync.server_error", { code: msg.error.code });
        if (msg.error.retryable) this.reconnectNow("server_error");
        return;
      }
    }
  }

  /** Sends unsent changes in order, at most one batch in flight per call. */
  private async flush(): Promise<void> {
    if (this.status !== "live" || !this.conn) return;
    const pending = (await this.opts.store.pending()).filter(
      (o) => !this.sentThisConnection.has(o.opId),
    );
    if (pending.length === 0) return;
    // Marked first: a change must never be on the wire without the device knowing it may be.
    await this.opts.store.markSent(
      pending.map((o) => o.opId),
      Date.now(),
    );
    if (this.status !== "live" || !this.conn) return;
    for (let i = 0; i < pending.length; i += MAX_OPS_PER_PUSH) {
      const batch = pending.slice(i, i + MAX_OPS_PER_PUSH);
      for (const o of batch) this.sentThisConnection.add(o.opId);
      this.sendRaw({ type: "push", ops: batch });
    }
  }

  private enqueueWork(fn: () => Promise<void>): void {
    this.queue = this.queue.then(fn).catch((err: unknown) => {
      this.opts.log?.warn("sync.failed", { err });
      if (!this.stopped) this.reconnectNow("error");
    });
  }

  private sendRaw(msg: unknown): void {
    try {
      this.conn?.send(JSON.stringify(msg));
    } catch {
      // The close handler reconnects.
    }
  }

  private setStatus(s: SyncStatus): void {
    if (this.status === s) return;
    this.status = s;
    this.emit({ type: "status", status: s });
  }

  private emit(e: SyncEvent): void {
    for (const fn of this.listeners) {
      try {
        fn(e);
      } catch {
        // A listener's bug must not stop syncing.
      }
    }
  }
}
