import type { ClientOp, ErrorBody } from "@prism/protocol";
import { LocalStore, SyncClient, type SyncClientOptions, type SyncStatus } from "@prism/sync";
import { nodeDb } from "@prism/sync/testing";
import { uuidv7 } from "uuidv7";
import { ManualTimers } from "./fake-timers";
import type { SimNetwork } from "./sim-network";

/** A phone or browser: its own SQLite copy and sync client, on a simulated network. */
export class SimDevice {
  readonly rejected: { op: ClientOp; error: ErrorBody }[] = [];
  readonly fatal: ErrorBody[] = [];
  status: SyncStatus = "offline";

  private constructor(
    readonly deviceId: string,
    readonly store: LocalStore,
    readonly client: SyncClient,
    readonly timers: ManualTimers,
    private readonly closeDb: () => void,
  ) {
    client.subscribe((e) => {
      if (e.type === "rejected") this.rejected.push({ op: e.op, error: e.error });
      if (e.type === "fatal") this.fatal.push(e.error);
      if (e.type === "status") this.status = e.status;
    });
  }

  static async create(
    net: SimNetwork,
    deviceId = uuidv7(),
    options: Partial<SyncClientOptions> = {},
  ): Promise<SimDevice> {
    const db = nodeDb();
    const store = await LocalStore.open(db);
    const timers = new ManualTimers();
    const client = new SyncClient({
      store,
      transport: net.transport(deviceId),
      fetchSnapshot: async () => net.snapshot(),
      random: () => 0.5,
      now: () => 0,
      setTimer: timers.set,
      clearTimer: timers.clear,
      ...options,
    });
    return new SimDevice(deviceId, store, client, timers, () => db.close());
  }

  async close(): Promise<void> {
    this.client.stop();
    await this.client.idle();
    this.closeDb();
  }

  /** Delivers everything in both directions until the network is quiet. */
  static async settle(net: SimNetwork, devices: SimDevice[], maxRounds = 200): Promise<void> {
    for (let round = 0; round < maxRounds; round++) {
      let moved = 0;
      for (const d of devices) {
        moved += net.toClient(d.deviceId);
        await d.client.idle();
        moved += net.toServer(d.deviceId);
        if (!net.isConnected(d.deviceId) && d.status !== "stopped") moved += d.timers.fireAll();
      }
      if (moved === 0 && devices.every((d) => net.queued(d.deviceId) === 0)) return;
    }
    throw new Error("network did not settle");
  }
}
