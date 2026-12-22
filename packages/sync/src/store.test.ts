import type { ClientOp } from "@prism/protocol";
import { uuidv7 } from "uuidv7";
import { describe, expect, it } from "vitest";
import { backoffDelay } from "./backoff";
import { GapError, LocalStore } from "./store";
import { nodeDb } from "./testing/node-db";

const device = uuidv7();
const createThread = (threadId = uuidv7()): ClientOp => ({
  opId: uuidv7(),
  deviceId: device,
  at: 5,
  type: "thread.create",
  threadId,
  title: null,
});

describe("LocalStore", () => {
  it("shows unsent changes without writing them to the confirmed tables", async () => {
    const store = await LocalStore.open(nodeDb());
    const op = createThread();
    await store.enqueue(op);
    expect(await store.threads()).toHaveLength(1);
    expect(await store.confirmed((tx) => tx.all("SELECT * FROM threads"))).toEqual([]);
  });

  it("removes the outbox entry in the same step the server's copy is applied", async () => {
    const store = await LocalStore.open(nodeDb());
    const op = createThread();
    await store.enqueue(op);
    await store.applyConfirmed([{ seq: 1, opId: op.opId, deviceId: device, at: 9, op }]);
    expect(await store.pending()).toEqual([]);
    expect(await store.threads()).toHaveLength(1);
    expect(await store.position()).toEqual({ lastSeq: 1, epoch: 1 });
  });

  it("reads one moment in time: a change that lands midway shows in the next read", async () => {
    const store = await LocalStore.open(nodeDb());
    const op = createThread();
    let arriving: Promise<number> | undefined;
    // A screen that needs two reads, such as a thread's messages and then its answers' states.
    const seen = await store.read(async (tx) => {
      const first = await tx.all("SELECT id FROM threads");
      arriving = store.applyConfirmed([{ seq: 1, opId: op.opId, deviceId: device, at: 9, op }]);
      await new Promise((r) => setTimeout(r, 5));
      return [first.length, (await tx.all("SELECT id FROM threads")).length];
    });
    expect(seen).toEqual([0, 0]);
    await arriving;
    expect(await store.threads()).toHaveLength(1);
  });

  it("counts a change as waiting or as confirmed, never as both", async () => {
    const store = await LocalStore.open(nodeDb());
    const op = createThread();
    await store.enqueue(op);
    const reading = store.read(async (tx, pending) => ({
      waiting: pending.length,
      confirmed: (await tx.all("SELECT value FROM sync_meta WHERE key = 'last_seq'")).length,
    }));
    await Promise.resolve(); // the read has begun
    await store.applyConfirmed([{ seq: 1, opId: op.opId, deviceId: device, at: 9, op }]);
    const { waiting, confirmed } = await reading;
    expect([
      [1, 0],
      [0, 1],
    ]).toContainEqual([waiting, confirmed]);
  });

  it("ignores changes it already has and refuses a gap", async () => {
    const store = await LocalStore.open(nodeDb());
    const a = createThread();
    const b = createThread();
    await store.applyConfirmed([{ seq: 1, opId: a.opId, deviceId: device, at: 1, op: a }]);
    expect(
      await store.applyConfirmed([{ seq: 1, opId: a.opId, deviceId: device, at: 1, op: a }]),
    ).toBe(0);
    await expect(
      store.applyConfirmed([{ seq: 3, opId: b.opId, deviceId: device, at: 1, op: b }]),
    ).rejects.toBeInstanceOf(GapError);
    expect(await store.position()).toMatchObject({ lastSeq: 1 });
  });

  it("keeps the same change once in the outbox", async () => {
    const store = await LocalStore.open(nodeDb());
    const op = createThread();
    await store.enqueue(op);
    await store.enqueue(op);
    expect(await store.pending()).toHaveLength(1);
  });

  it("queues several changes in one step, in order, or none of them", async () => {
    const store = await LocalStore.open(nodeDb());
    const a = createThread();
    const b = createThread();
    await store.enqueue(a, b);
    expect((await store.pending()).map((o) => o.opId)).toEqual([a.opId, b.opId]);

    const c = createThread();
    await expect(
      store.enqueue(c, { ...createThread(), threadId: "nope" } as ClientOp),
    ).rejects.toThrow();
    expect((await store.pending()).map((o) => o.opId)).toEqual([a.opId, b.opId]);
  });

  it("lets reads asked for together share one replay of the unsent changes", async () => {
    const db = nodeDb();
    let replays = 0;
    const counted = {
      ...db,
      scratch: <T>(fn: Parameters<typeof db.scratch<T>>[0]) => {
        replays++;
        return db.scratch(fn);
      },
    };
    const store = await LocalStore.open(counted);
    const a = createThread();
    await store.enqueue(a, createThread());
    const [threads, seen] = await Promise.all([
      store.threads(),
      store.read(async (_tx, pending) => pending.map((o) => o.opId)),
      store.read(async (tx) => tx.all("SELECT 1")),
    ]);
    expect(threads).toHaveLength(2);
    expect(seen?.[0]).toBe(a.opId);
    expect(replays).toBe(1);
  });

  it("keeps one failing read from failing the others read with it", async () => {
    const store = await LocalStore.open(nodeDb());
    await store.enqueue(createThread());
    const [bad, good] = await Promise.allSettled([
      store.read(async (tx) => tx.all("SELECT * FROM no_such_table")),
      store.threads(),
    ]);
    expect(bad.status).toBe("rejected");
    expect(good.status === "fulfilled" && good.value).toHaveLength(1);
  });

  it("answers reads from the attempt that finished when the database runs the batch again", async () => {
    const db = nodeDb();
    let attempts = 0;
    // Like the browser database when the tab that owns it closes mid-read: the first attempt's
    // statements fail, then the whole transaction runs again.
    const retrying = {
      ...db,
      scratch: async <T>(fn: Parameters<typeof db.scratch<T>>[0]) => {
        attempts++;
        await db
          .scratch((tx) =>
            fn({
              run: (sql, params) => tx.run(sql, params),
              // The replay of unsent changes gets through; the reads after it do not.
              all: (sql, params) =>
                sql.includes("deleted_at IS NULL")
                  ? Promise.reject(new Error("owner changed"))
                  : tx.all(sql, params),
            }),
          )
          .catch(() => {});
        return db.scratch(fn);
      },
    };
    const store = await LocalStore.open(retrying);
    await store.enqueue(createThread());
    expect(await store.threads()).toHaveLength(1);
    expect(attempts).toBe(1);
  });

  it("remembers which unsent changes have ever gone out, until they are confirmed", async () => {
    const store = await LocalStore.open(nodeDb());
    const a = createThread();
    const b = createThread();
    await store.enqueue(a, b);
    expect(await store.everSent()).toEqual(new Set());
    await store.markSent([a.opId], 10);
    await store.markSent([a.opId], 20);
    expect(await store.everSent()).toEqual(new Set([a.opId]));
    await store.applyConfirmed([{ seq: 1, opId: a.opId, deviceId: device, at: 9, op: a }]);
    expect(await store.everSent()).toEqual(new Set());
  });

  it("refuses to queue an invalid change", async () => {
    const store = await LocalStore.open(nodeDb());
    await expect(
      store.enqueue({ ...createThread(), threadId: "nope" } as ClientOp),
    ).rejects.toThrow();
  });
});

describe("backoffDelay", () => {
  it("grows exponentially and never exceeds the cap", () => {
    expect(backoffDelay(0, () => 1)).toBe(500);
    expect(backoffDelay(3, () => 1)).toBe(4000);
    expect(backoffDelay(50, () => 1)).toBe(30_000);
  });

  it("spreads devices out with jitter", () => {
    expect(backoffDelay(3, () => 0.25)).toBe(1000);
  });
});
