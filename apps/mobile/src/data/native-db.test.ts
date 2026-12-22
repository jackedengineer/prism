import { fakeSqlite } from "./fake-sqlite";
import { nativeDb } from "./native-db";

async function fresh() {
  const raw = fakeSqlite();
  const db = await nativeDb(raw);
  await db.run("CREATE TABLE t (v TEXT)");
  return { db, raw };
}

const values = async (db: Awaited<ReturnType<typeof fresh>>["db"]) =>
  (await db.all<{ v: string }>("SELECT v FROM t ORDER BY rowid")).map((r) => r.v);

it("commits a transaction that resolves", async () => {
  const { db } = await fresh();
  await db.transaction(async (tx) => {
    await tx.run("INSERT INTO t VALUES (?)", ["a"]);
    await tx.run("INSERT INTO t VALUES (?)", ["b"]);
  });
  expect(await values(db)).toEqual(["a", "b"]);
});

it("rolls back a transaction that throws, and passes the error on", async () => {
  const { db } = await fresh();
  await expect(
    db.transaction(async (tx) => {
      await tx.run("INSERT INTO t VALUES (?)", ["a"]);
      throw new Error("boom");
    }),
  ).rejects.toThrow("boom");
  expect(await values(db)).toEqual([]);
});

it("always rolls back a scratch transaction, but its reads see its own writes", async () => {
  const { db } = await fresh();
  const seen = await db.scratch(async (tx) => {
    await tx.run("INSERT INTO t VALUES (?)", ["draft"]);
    return tx.all<{ v: string }>("SELECT v FROM t");
  });
  expect(seen).toEqual([{ v: "draft" }]);
  expect(await values(db)).toEqual([]);
});

it("runs transactions one at a time, so they never interleave", async () => {
  const { db } = await fresh();
  const order: string[] = [];
  const slow = db.transaction(async (tx) => {
    order.push("a start");
    await new Promise((r) => setTimeout(r, 20));
    await tx.run("INSERT INTO t VALUES (?)", ["a"]);
    order.push("a end");
  });
  const quick = db.transaction(async (tx) => {
    order.push("b start");
    await tx.run("INSERT INTO t VALUES (?)", ["b"]);
    order.push("b end");
  });
  const read = db.all<{ v: string }>("SELECT v FROM t");
  await Promise.all([slow, quick]);
  expect(order).toEqual(["a start", "a end", "b start", "b end"]);
  expect((await read).map((r) => r.v)).toEqual(["a", "b"]);
});

it("keeps working after a failed transaction", async () => {
  const { db } = await fresh();
  await db.transaction(async () => Promise.reject(new Error("no"))).catch(() => {});
  await db.run("INSERT INTO t VALUES (?)", ["after"]);
  expect(await values(db)).toEqual(["after"]);
});
