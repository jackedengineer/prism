import sqlite3InitModule from "@sqlite.org/sqlite-wasm";
import { afterEach, describe, expect, it } from "vitest";
import { type DbRole, openWebDb, type WebDb } from "./client";
import { Engine, type RawDb } from "./engine";

const open: WebDb[] = [];

function tab(account = "0193f3b0-0000-7000-8000-000000000001"): WebDb {
  const db = openWebDb(
    new Worker(new URL("./worker.ts", import.meta.url), { type: "module" }),
    account,
  );
  open.push(db);
  return db;
}

function role(db: WebDb, want: DbRole["role"]): Promise<DbRole> {
  return new Promise((resolve) => {
    const off = db.onRole((r) => {
      if (r.role === want) {
        queueMicrotask(() => off());
        resolve(r);
      }
    });
  });
}

async function fresh(db: WebDb): Promise<void> {
  await db.run("DROP TABLE IF EXISTS t");
  await db.run("CREATE TABLE t (id TEXT PRIMARY KEY, n INTEGER NOT NULL DEFAULT 0)");
}

afterEach(async () => {
  for (const db of open.splice(0)) db.close();
  // Let the browser release the lock and file handles before the next test.
  await new Promise((r) => setTimeout(r, 200));
});

describe("browser database", () => {
  it("opens SQLite on OPFS and becomes the leader in the only tab", async () => {
    const db = tab();
    expect(await role(db, "leader")).toMatchObject({ storage: "opfs", fallbackReason: null });
  });

  it("commits a transaction, and rolls back one that throws or is scratch", async () => {
    const db = tab();
    await fresh(db);
    await db.transaction(async (tx) => {
      await tx.run("INSERT INTO t (id) VALUES ('a')");
      await tx.run("INSERT INTO t (id) VALUES ('b')");
    });
    await expect(
      db.transaction(async (tx) => {
        await tx.run("INSERT INTO t (id) VALUES ('c')");
        throw new Error("no");
      }),
    ).rejects.toThrow("no");
    const seen = await db.scratch(async (tx) => {
      await tx.run("INSERT INTO t (id) VALUES ('d')");
      return tx.all<{ id: string }>("SELECT id FROM t ORDER BY id");
    });
    expect(seen.map((r) => r.id)).toEqual(["a", "b", "d"]);
    expect((await db.all<{ id: string }>("SELECT id FROM t ORDER BY id")).map((r) => r.id)).toEqual(
      ["a", "b"],
    );
  });

  it("keeps the on-disk journal for saves while scratch reads use memory", async () => {
    const db = tab();
    await fresh(db);
    const mode = async () =>
      (await db.all<{ journal_mode: string }>("PRAGMA journal_mode"))[0]?.journal_mode;
    expect(await mode()).toBe("persist");
    const inside = await db.scratch(async (tx) => {
      await tx.run("INSERT INTO t (id) VALUES ('s')");
      return (await tx.all<{ journal_mode: string }>("PRAGMA journal_mode"))[0]?.journal_mode;
    });
    expect(inside).toBe("memory");
    expect(await mode()).toBe("persist");
    await db.transaction(async (tx) => {
      await tx.run("INSERT INTO t (id) VALUES ('kept')");
    });
    expect((await db.all<{ id: string }>("SELECT id FROM t")).map((r) => r.id)).toEqual(["kept"]);
  });

  it("keeps data after the tab closes and opens again", async () => {
    const first = tab();
    await fresh(first);
    await first.run("INSERT INTO t (id) VALUES ('kept')");
    first.close();
    await new Promise((r) => setTimeout(r, 200));
    const again = tab();
    expect(await again.all("SELECT id FROM t")).toEqual([{ id: "kept" }]);
  });

  it("keeps each account's data apart, each with its own leader", async () => {
    const a = tab("0193f3b0-0000-7000-8000-00000000000a");
    const b = tab("0193f3b0-0000-7000-8000-00000000000b");
    await Promise.all([role(a, "leader"), role(b, "leader")]);
    await fresh(a);
    await a.run("INSERT INTO t (id) VALUES ('only-a')");
    expect(await b.all("SELECT name FROM sqlite_master WHERE name = 't'")).toEqual([]);
  });

  it("wipes one account's data and leaves the file gone after reopening", async () => {
    const account = "0193f3b0-0000-7000-8000-00000000000c";
    const first = tab(account);
    await role(first, "leader");
    await fresh(first);
    await first.run("INSERT INTO t (id) VALUES ('private')");
    await first.wipe();
    first.close();
    await new Promise((r) => setTimeout(r, 200));
    const again = tab(account);
    await role(again, "leader");
    expect(await again.all("SELECT name FROM sqlite_master WHERE name = 't'")).toEqual([]);
  });

  it("lets a second tab read and write through the leader", async () => {
    const a = tab();
    await role(a, "leader");
    await fresh(a);
    const b = tab();
    expect(b.current.role).toBe("follower");
    await b.transaction(async (tx) => {
      await tx.run("INSERT INTO t (id) VALUES ('from-b')");
    });
    expect(await a.all("SELECT id FROM t")).toEqual([{ id: "from-b" }]);
  });

  it("hands the database to another tab when the leader closes, losing and doubling nothing", async () => {
    const a = tab();
    await role(a, "leader");
    await fresh(a);
    const b = tab();
    await b.all("SELECT 1"); // b has found the leader
    const promoted = role(b, "leader");
    const writes: Promise<unknown>[] = [];
    for (let i = 0; i < 200; i++) {
      writes.push(b.run("INSERT INTO t (id) VALUES (?)", [`w${i}`]));
      writes.push(
        b.transaction(async (tx) => {
          await tx.run("INSERT INTO t (id) VALUES (?)", [`x${i}`]);
          await tx.run("UPDATE t SET n = n + 1 WHERE id = ?", [`x${i}`]);
        }),
      );
      if (i === 60) a.close();
    }
    await Promise.all(writes);
    await promoted;
    const rows = await b.all<{ id: string; n: number }>("SELECT id, n FROM t");
    expect(rows).toHaveLength(400);
    expect(rows.filter((r) => r.id.startsWith("x")).every((r) => r.n === 1)).toBe(true);
  });

  it("runs a transaction again after the leader closes, even when the code inside caught the error", async () => {
    const a = tab();
    await role(a, "leader");
    await fresh(a);
    await a.run("INSERT INTO t (id, n) VALUES ('k', 7)");
    const b = tab();
    await b.all("SELECT 1"); // b has found the leader
    const promoted = role(b, "leader");
    let runs = 0;
    const read = b.scratch(async (tx) => {
      runs++;
      if (runs === 1) {
        a.close();
        await promoted;
      }
      // Like a batch of reads that catches each read's error on its own.
      try {
        return (await tx.all<{ n: number }>("SELECT n FROM t WHERE id = 'k'"))[0]?.n ?? null;
      } catch {
        return "failed";
      }
    });
    expect(await read).toBe(7);
    expect(runs).toBe(2);
  });
});

describe("engine", () => {
  async function memory(): Promise<RawDb> {
    const sqlite3 = await sqlite3InitModule();
    const db = new sqlite3.oo1.DB(":memory:") as unknown as RawDb;
    db.exec("CREATE TABLE t (id TEXT PRIMARY KEY)");
    return db;
  }

  it("refuses to commit a scratch transaction", async () => {
    const engine = new Engine(await memory());
    await engine.handle("tab", { k: "begin", tx: "x", scratch: true });
    await expect(engine.handle("tab", { k: "commit", tx: "x", rpcId: "r" })).rejects.toThrow(
      /scratch/,
    );
  });

  it("applies a resent write once and returns the first result", async () => {
    const engine = new Engine(await memory());
    const call = {
      k: "atomic",
      rpcId: "r1",
      sql: "INSERT INTO t (id) VALUES ('a') RETURNING id",
      params: [],
    } as const;
    expect(await engine.handle("tab1", call)).toEqual([{ id: "a" }]);
    expect(await engine.handle("tab2", call)).toEqual([{ id: "a" }]);
  });

  it("answers whether a transaction committed, for a tab that lost the reply", async () => {
    const engine = new Engine(await memory());
    await engine.handle("tab1", { k: "begin", tx: "t1" });
    await engine.handle("tab1", {
      k: "exec",
      tx: "t1",
      sql: "INSERT INTO t (id) VALUES ('b')",
      params: [],
    });
    await engine.handle("tab1", { k: "commit", tx: "t1", rpcId: "c1" });
    expect(await engine.handle("tab1", { k: "committed", rpcId: "c1" })).toBe(true);
    expect(await engine.handle("tab1", { k: "committed", rpcId: "c2" })).toBe(false);
  });

  it("makes other tabs wait for an open transaction, and releases a gone tab's", async () => {
    const engine = new Engine(await memory());
    await engine.handle("tab1", { k: "begin", tx: "t1" });
    let done = false;
    const other = engine
      .handle("tab2", { k: "atomic", rpcId: "r", sql: "SELECT COUNT(*) AS n FROM t", params: [] })
      .then((v) => {
        done = true;
        return v;
      });
    await new Promise((r) => setTimeout(r, 20));
    expect(done).toBe(false);
    engine.dropOwner("tab1");
    expect(await other).toEqual([{ n: 0 }]);
    await expect(
      engine.handle("tab1", { k: "exec", tx: "t1", sql: "SELECT 1", params: [] }),
    ).rejects.toMatchObject({ name: "TxLost" });
  });
});
