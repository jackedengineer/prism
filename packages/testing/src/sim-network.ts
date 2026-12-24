import { migrate, policyFrom, SyncHub, WorkspaceStore } from "@prism/api/workspace";
import { createLogger, memorySink, newTraceContext, noopMetrics } from "@prism/observability";
import type { MessagePart, RunStatus, Snapshot, Usage } from "@prism/protocol";
import type { Connection, ConnectionHandlers, Transport } from "@prism/sync";
import Database from "better-sqlite3";
import { nodeSql } from "./node-sql";

interface Link {
  deviceId: string;
  up: boolean;
  /** Server closed it: frames already sent still arrive, then the device sees the close. */
  closing: { code: number; reason: string } | null;
  ready: boolean;
  handlers: ConnectionHandlers;
  toServer: string[];
  toClient: (string | "__open__")[];
}

/**
 * A workspace server and network in one process. Runs the real store and sync protocol.
 * Nothing is delivered until a test says so, which lets property tests pick the
 * interleavings: which device hears what, when, and which connections drop.
 */
export class SimNetwork {
  readonly store: WorkspaceStore;
  readonly hub: SyncHub;
  readonly db: Database.Database;
  private readonly links = new Map<string, Link>();
  private clock = 1_700_000_000_000;
  /** Runs the server started; tests finish them with `completeRun`. */
  readonly startedRuns: string[] = [];
  /** Runs the server was asked to stop, in order. */
  readonly stoppedRuns: string[] = [];

  /** `env` is what decides which models answer, as in a deployment. Simulated ones by default. */
  constructor(env: Parameters<typeof policyFrom>[0] = {}) {
    this.db = new Database(":memory:");
    const { sql, transact } = nodeSql(this.db);
    migrate(sql);
    this.store = new WorkspaceStore(sql, transact, () => this.clock++, policyFrom(env));
    this.hub = new SyncHub({
      store: this.store,
      peers: () => [...this.links.values()].filter((l) => l.up).map((l) => this.peer(l)),
      onEffects: (effects) => {
        for (const e of effects) {
          if (e.kind === "dispatchRun") this.startedRuns.push(e.runId);
          else if (e.kind === "stopRun") this.stoppedRuns.push(e.runId);
        }
      },
      log: createLogger({ service: "sim", sink: memorySink(), level: "error" }),
      metrics: noopMetrics,
    });
  }

  /** A transport for one device. Each call opens a new connection, as a reconnect does. */
  transport(deviceId: string): Transport {
    return (handlers) => {
      const old = this.links.get(deviceId);
      if (old) old.up = false;
      const link: Link = {
        closing: null,
        deviceId,
        up: true,
        ready: false,
        handlers,
        toServer: [],
        toClient: ["__open__"],
      };
      this.links.set(deviceId, link);
      const conn: Connection = {
        send: (text) => {
          if (link.up && !link.closing) link.toServer.push(text);
        },
        close: () => {
          link.up = false;
        },
      };
      return conn;
    };
  }

  /** Delivers up to `n` queued frames from the device to the server. Returns how many. */
  toServer(deviceId: string, n = Number.POSITIVE_INFINITY): number {
    const link = this.links.get(deviceId);
    let count = 0;
    while (link?.up && !link.closing && link.toServer.length > 0 && count < n) {
      const frame = link.toServer.shift() as string;
      this.hub.receive(this.peer(link), frame, newTraceContext());
      count++;
    }
    return count;
  }

  /** Delivers up to `n` queued frames from the server to the device. */
  toClient(deviceId: string, n = Number.POSITIVE_INFINITY): number {
    const link = this.links.get(deviceId);
    let count = 0;
    while (link?.up && link.toClient.length > 0 && count < n) {
      const frame = link.toClient.shift() as string;
      if (frame === "__open__") link.handlers.onOpen();
      else link.handlers.onMessage(frame);
      count++;
    }
    if (link?.up && link.closing && link.toClient.length === 0) {
      link.up = false;
      link.handlers.onClose(link.closing.code, link.closing.reason);
      count++;
    }
    return count;
  }

  /** The connection drops without warning; queued frames are lost. */
  cut(deviceId: string): void {
    const link = this.links.get(deviceId);
    if (!link?.up) return;
    link.up = false;
    link.toServer.length = 0;
    link.toClient.length = 0;
    link.handlers.onClose(1006, "cut");
  }

  isConnected(deviceId: string): boolean {
    return this.links.get(deviceId)?.up ?? false;
  }

  queued(deviceId: string): number {
    const l = this.links.get(deviceId);
    return l?.up ? l.toServer.length + l.toClient.length : 0;
  }

  completeRun(
    runId: string,
    result: { status: RunStatus; parts: MessagePart[]; usage?: Usage },
  ): void {
    this.hub.broadcast(this.store.completeRun(runId, result));
  }

  close(): void {
    this.db.close();
  }

  snapshot(): Snapshot {
    return this.store.snapshot();
  }

  private peer(link: Link) {
    return {
      deviceId: link.deviceId,
      ready: link.ready,
      expiresAt: Number.POSITIVE_INFINITY,
      markReady: () => {
        link.ready = true;
      },
      send: (msg: unknown) => {
        if (link.up) link.toClient.push(JSON.stringify(msg));
      },
      close: (code: number, reason: string) => {
        link.closing = { code, reason };
      },
    };
  }
}
