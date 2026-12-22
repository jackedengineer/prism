import type { SqlDb } from "@prism/sync";
import { type NativeSqlite, nativeDb } from "./native-db";

export interface AccountDb extends SqlDb {
  close(): Promise<void>;
  /** Closes and deletes this account's database: sign-out. */
  wipe(): Promise<void>;
}

/** Opening and deleting database files by name; expo-sqlite on a phone, fakes in tests. */
export interface DbFiles {
  open(name: string): Promise<NativeSqlite>;
  remove(name: string): Promise<void>;
}

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const nameFor = (userId: string) => {
  if (!ID.test(userId)) throw new Error("bad account id");
  return `prism-${userId}.db`;
};

/** Deletes the database of an account that has left this phone, whether it exists or not. */
export async function removeAccountDb(userId: string, files: DbFiles): Promise<void> {
  const name = nameFor(userId);
  // Deleting a file that isn't there fails, and opening makes one.
  await (await files.open(name)).closeAsync();
  await files.remove(name);
}

/**
 * This account's database on this phone, one file per account. The file records the device
 * it was made for. A copy restored onto another phone, or kept after the app's secure storage
 * was cleared, belongs to a device that no longer exists: it is deleted and started again
 * rather than replaying old unsent changes (architecture D1). Sync refills it from the server.
 */
export async function openAccountDb(
  who: { userId: string; deviceId: string },
  files: DbFiles,
): Promise<AccountDb> {
  if (!ID.test(who.deviceId)) throw new Error("bad device id");
  const name = nameFor(who.userId);

  let raw = await files.open(name);
  let db = await nativeDb(raw);
  await db.run("CREATE TABLE IF NOT EXISTS _device (device_id TEXT NOT NULL)");
  const owner = await db.all<{ device_id: string }>("SELECT device_id FROM _device");
  if (owner.length > 0 && owner[0]?.device_id !== who.deviceId) {
    await raw.closeAsync();
    await files.remove(name);
    raw = await files.open(name);
    db = await nativeDb(raw);
    await db.run("CREATE TABLE IF NOT EXISTS _device (device_id TEXT NOT NULL)");
  }
  if (owner.length === 0 || owner[0]?.device_id !== who.deviceId) {
    await db.run("INSERT INTO _device (device_id) VALUES (?)", [who.deviceId]);
  }

  return {
    ...db,
    close: () => raw.closeAsync(),
    wipe: async () => {
      await raw.closeAsync();
      await files.remove(name);
    },
  };
}
