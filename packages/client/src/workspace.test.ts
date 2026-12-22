// @vitest-environment node
import { createLogger, memorySink } from "@prism/observability";
import type { ClientOp } from "@prism/protocol";
import { type LocalStore, SyncClient } from "@prism/sync";
import { nodeDb } from "@prism/sync/testing";
import { ManualTimers, SimNetwork } from "@prism/testing";
import { uuidv7 } from "uuidv7";
import { afterEach, describe, expect, it } from "vitest";
import { type RoleSource, Workspace } from "./workspace";

const log = createLogger({ service: "web-test", sink: memorySink(), level: "error" });

/** A role source the test controls, like the database worker's role messages. */
function roles(initial: "leader" | "follower") {
  let current = initial;
  const fns = new Set<(r: { role: "leader" | "follower" }) => void>();
  const source: RoleSource = {
    onRole(fn) {
      fns.add(fn);
      fn({ role: current });
      return () => fns.delete(fn);
    },
  };
  return {
    source,
    promote() {
      current = "leader";
      for (const fn of fns) fn({ role: current });
    },
  };
}

const opened: Workspace[] = [];
afterEach(() => {
  for (const w of opened.splice(0)) w.close();
});

async function setup() {
  const net = new SimNetwork();
  const deviceId = uuidv7();
  const db = nodeDb();
  const timers = new ManualTimers();
  const channel = `prism-test-${uuidv7()}`;
  const makeClient = (store: LocalStore) =>
    new SyncClient({
      store,
      transport: net.transport(deviceId),
      fetchSnapshot: async () => net.snapshot(),
      setTimer: timers.set,
      clearTimer: timers.clear,
    });
  const tab = async (role: "leader" | "follower") => {
    const r = roles(role);
    const w = await Workspace.open({
      db,
      roles: r.source,
      makeClient,
      bus: new BroadcastChannel(channel),
      log,
    });
    opened.push(w);
    return { w, promote: r.promote };
  };
  const settle = async () => {
    for (let i = 0; i < 50; i++) {
      await new Promise((r) => setTimeout(r, 5)); // BroadcastChannel delivery
      const moved = net.toClient(deviceId) + net.toServer(deviceId);
      if (moved === 0 && net.queued(deviceId) === 0) return;
    }
    throw new Error("did not settle");
  };
  return { net, deviceId, tab, settle };
}

const createThread = (deviceId: string): ClientOp => ({
  opId: uuidv7(),
  deviceId,
  at: Date.now(),
  type: "thread.create",
  threadId: uuidv7(),
  title: null,
});

describe("workspace across tabs", () => {
  it("shows a change in the tab that made it at once, and in the other tab", async () => {
    const { tab, deviceId } = await setup();
    const leader = await tab("leader");
    const follower = await tab("follower");
    let followerSaw = 0;
    follower.w.onChange(() => followerSaw++);
    await leader.w.mutate(createThread(deviceId));
    expect(await leader.w.store.threads()).toHaveLength(1);
    await new Promise((r) => setTimeout(r, 20));
    expect(followerSaw).toBeGreaterThan(0);
    expect(await follower.w.store.threads()).toHaveLength(1);
  });

  it("sends a change made in a follower tab through the leader's connection", async () => {
    const { tab, deviceId, net, settle } = await setup();
    await tab("leader");
    const follower = await tab("follower");
    await settle();
    await follower.w.mutate(createThread(deviceId));
    await settle();
    expect(net.snapshot().threads).toHaveLength(1);
    expect(await follower.w.waitingCount()).toEqual({ messages: 0, other: 0 });
  });

  it("tells a tab opened later what the leader's sync status is", async () => {
    const { tab, settle } = await setup();
    await tab("leader");
    await settle();
    const follower = await tab("follower");
    await new Promise((r) => setTimeout(r, 20));
    expect(follower.w.syncStatus).toBe("live");
  });

  it("sends what a follower saved while no tab led, once it becomes the leader", async () => {
    const { tab, deviceId, net, settle } = await setup();
    const only = await tab("follower");
    await only.w.mutate(createThread(deviceId));
    only.promote();
    await settle();
    expect(net.snapshot().threads).toHaveLength(1);
  });

  it("waits for what is on its way before signing out, but not for what can't be sent", async () => {
    const { tab, deviceId, settle } = await setup();
    const leader = await tab("leader");
    await settle();
    await leader.w.mutate(createThread(deviceId));
    const sent = leader.w.allSent();
    await settle();
    expect(await sent).toBe(true);
    await leader.w.mutate(createThread(deviceId)); // and the reply never comes
    expect(await leader.w.allSent(60)).toBe(false);

    const offline = await (await setup()).tab("follower");
    expect(await offline.w.allSent()).toBe(true);
    await offline.w.mutate(createThread(deviceId));
    expect(await offline.w.allSent()).toBe(false);
  });
});
