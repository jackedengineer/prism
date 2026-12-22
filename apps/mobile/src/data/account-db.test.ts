import { LocalStore } from "@prism/sync";
import { openAccountDb, removeAccountDb } from "./account-db";
import { fakeSqlite } from "./fake-sqlite";
import type { NativeSqlite } from "./native-db";

/** A phone's files: one fake database per name, kept across opens until removed. */
function files() {
  const dbs = new Map<string, NativeSqlite & { closed: boolean }>();
  const opened: string[] = [];
  const removed: string[] = [];
  return {
    opened,
    removed,
    open: async (name: string) => {
      opened.push(name);
      const existing = dbs.get(name);
      if (existing && !existing.closed) return existing;
      const db = fakeSqlite();
      dbs.set(name, db);
      return db;
    },
    remove: async (name: string) => {
      removed.push(name);
      dbs.delete(name);
    },
  };
}

const user = "0190f0f0-0000-7000-8000-000000000001";
const device = "0190f0f0-0000-7000-8000-0000000000d1";

it("opens one database per account, ready for the sync engine", async () => {
  const fs = files();
  const db = await openAccountDb({ userId: user, deviceId: device }, fs);
  expect(fs.opened).toEqual([`prism-${user}.db`]);
  await expect(LocalStore.open(db)).resolves.toBeInstanceOf(LocalStore);
});

it("keeps the database when it was made for this device", async () => {
  const fs = files();
  const first = await openAccountDb({ userId: user, deviceId: device }, fs);
  await first.run("CREATE TABLE kept (v TEXT)");
  const again = await openAccountDb({ userId: user, deviceId: device }, fs);
  await expect(again.all("SELECT * FROM kept")).resolves.toEqual([]);
  expect(fs.removed).toEqual([]);
});

it("starts over when the file was made for another device, so a restored copy replays nothing", async () => {
  const fs = files();
  await openAccountDb({ userId: user, deviceId: device }, fs);
  const other = "0190f0f0-0000-7000-8000-0000000000d2";
  const db = await openAccountDb({ userId: user, deviceId: other }, fs);
  expect(fs.removed).toEqual([`prism-${user}.db`]);
  await expect(db.all("SELECT device_id FROM _device")).resolves.toEqual([{ device_id: other }]);
});

it("refuses an account id that isn't one, so a name can't reach another file", async () => {
  await expect(openAccountDb({ userId: "../x", deviceId: device }, files())).rejects.toThrow();
});

it("removes the account's database on sign-out", async () => {
  const fs = files();
  const db = await openAccountDb({ userId: user, deviceId: device }, fs);
  await db.wipe();
  expect(fs.removed).toEqual([`prism-${user}.db`]);
});

it("deletes what an account left behind, even when the file is already gone", async () => {
  const fs = files();
  const exists = new Set<string>();
  const phone = {
    // As expo-sqlite: an open file or a missing one can't be deleted.
    open: async (name: string) => {
      exists.add(name);
      return fs.open(name);
    },
    remove: async (name: string) => {
      if (!exists.delete(name)) throw new Error("Database not found");
      if (!(await fs.open(name)).closed) await fs.remove(name);
    },
  };
  await removeAccountDb(user, phone);
  await removeAccountDb(user, phone);
  expect(exists.size).toBe(0);
  await expect(removeAccountDb("../x", phone)).rejects.toThrow();
});
