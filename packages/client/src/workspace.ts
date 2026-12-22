import type { Logger } from "@prism/observability";
import type { ClientOp, ErrorBody } from "@prism/protocol";
import { LocalStore, type SqlDb, type SyncClient, type SyncStatus } from "@prism/sync";

/** What this tab shows about sync. Followers repeat what the leader tab reports. */
export type TabSyncStatus = SyncStatus | "starting";

export interface Rejection {
  op: ClientOp;
  error: ErrorBody;
}

/** Messages between tabs of the same browser. Ids only, never content beyond the op. */
type TabMessage =
  | { t: "changed" }
  | { t: "outbox" }
  | { t: "status"; status: TabSyncStatus }
  | { t: "status?" }
  | { t: "rejected"; rejection: Rejection };

export interface TabBus {
  postMessage(m: unknown): void;
  onmessage: ((e: MessageEvent) => void) | null;
  close(): void;
}

export interface RoleSource {
  onRole(fn: (r: { role: "leader" | "follower" }) => void): () => void;
}

export interface WorkspaceDeps {
  db: SqlDb;
  roles: RoleSource;
  /** Made once, in the leader tab only. */
  makeClient: (store: LocalStore) => SyncClient;
  bus: TabBus;
  log: Logger;
}

/**
 * The workspace as one tab sees it. Every tab reads and writes the shared database; the
 * leader tab also holds the one connection to the server and tells the others what changed.
 */
export class Workspace {
  private client: SyncClient | null = null;
  private status: TabSyncStatus = "starting";
  private readonly dataListeners = new Set<() => void>();
  private readonly statusListeners = new Set<(s: TabSyncStatus) => void>();
  private readonly rejectionListeners = new Set<(r: Rejection) => void>();
  private readonly offRole: () => void;

  private constructor(
    readonly store: LocalStore,
    private readonly deps: WorkspaceDeps,
  ) {
    deps.bus.onmessage = (e) => this.onTabMessage(e.data as TabMessage);
    this.offRole = deps.roles.onRole((r) => {
      if (r.role === "leader") this.lead();
    });
    this.post({ t: "status?" });
  }

  static async open(deps: WorkspaceDeps): Promise<Workspace> {
    const store = await LocalStore.open(deps.db);
    return new Workspace(store, deps);
  }

  get isLeader(): boolean {
    return this.client !== null;
  }

  get syncStatus(): TabSyncStatus {
    return this.status;
  }

  /** Data changed in this tab or another; screens re-read. */
  onChange(fn: () => void): () => void {
    this.dataListeners.add(fn);
    return () => this.dataListeners.delete(fn);
  }

  onStatus(fn: (s: TabSyncStatus) => void): () => void {
    this.statusListeners.add(fn);
    return () => this.statusListeners.delete(fn);
  }

  onRejected(fn: (r: Rejection) => void): () => void {
    this.rejectionListeners.add(fn);
    return () => this.rejectionListeners.delete(fn);
  }

  /** Saves a change and shows it at once; it is sent by the leader tab when possible. */
  async mutate(...ops: ClientOp[]): Promise<void> {
    if (this.client) {
      await this.client.mutate(...ops); // emits "changed", which reaches the other tabs
      return;
    }
    await this.store.enqueue(...ops);
    this.changed();
    this.post({ t: "changed" });
    this.post({ t: "outbox" });
  }

  /**
   * Takes back changes that haven't been sent, for example a message the person no longer
   * wants to send. Only safe while offline: a change already on the wire may still arrive.
   */
  async discard(...opIds: string[]): Promise<void> {
    if (opIds.length === 0) return;
    await this.store.drop(...opIds);
    this.changed();
    this.post({ t: "changed" });
  }

  /** A screen's read failed; it keeps its last result and reads again on the next change. */
  reportReadFailure(err: unknown): void {
    this.deps.log.error("store.read_failed", { err });
  }

  /** Changes saved here but not yet confirmed by the server. */
  async waitingCount(): Promise<{ messages: number; other: number }> {
    const pending = await this.store.pending();
    const messages = pending.filter((op) => op.type === "message.append").length;
    return { messages, other: pending.length - messages };
  }

  /**
   * Gives changes already on their way a moment to arrive, for example before signing out.
   * True when nothing is left to send; false at once when they can't be sent now.
   */
  async allSent(limitMs = 3_000): Promise<boolean> {
    const until = Date.now() + limitMs;
    for (;;) {
      if ((await this.store.pending()).length === 0) return true;
      if (this.status !== "live" || Date.now() >= until) return false;
      await new Promise((r) => setTimeout(r, 50));
    }
  }

  close(): void {
    this.offRole();
    this.client?.stop();
    this.deps.bus.close();
  }

  private lead(): void {
    if (this.client) return;
    const client = this.deps.makeClient(this.store);
    this.client = client;
    client.subscribe((e) => {
      switch (e.type) {
        case "changed":
          this.changed();
          this.post({ t: "changed" });
          return;
        case "status":
          this.setStatus(e.status);
          this.post({ t: "status", status: e.status });
          return;
        case "rejected": {
          const rejection = { op: e.op, error: e.error };
          this.emitRejection(rejection);
          this.post({ t: "rejected", rejection });
          return;
        }
        case "fatal":
          this.deps.log.error("sync.fatal", { code: e.error.code });
          return;
      }
    });
    this.deps.log.info("sync.leader");
    // Changes other tabs saved while no tab led are sent once the connection is live.
    client.start();
  }

  private onTabMessage(m: TabMessage): void {
    switch (m.t) {
      case "changed":
        this.changed();
        return;
      case "outbox":
        this.client?.kick();
        return;
      case "status":
        if (!this.client) this.setStatus(m.status);
        return;
      case "status?":
        if (this.client) this.post({ t: "status", status: this.status });
        return;
      case "rejected":
        this.emitRejection(m.rejection);
        return;
    }
  }

  private changed(): void {
    for (const fn of this.dataListeners) fn();
  }

  private setStatus(s: TabSyncStatus): void {
    if (s === this.status) return;
    this.status = s;
    for (const fn of this.statusListeners) fn(s);
  }

  private emitRejection(r: Rejection): void {
    for (const fn of this.rejectionListeners) fn(r);
  }

  private post(m: TabMessage): void {
    this.deps.bus.postMessage(m);
  }
}
