import type { SqlDb } from "@prism/sync";
import { type NativeSqlite, nativeDb } from "./native-db";

export interface AccountDb extends SqlDb {
  /** Closes and deletes this account's database: sign-out. */
  wipe(): Promise<void>;
}

/** Opening and deleting database files by name; expo-sqlite on a phone, fakes in tests. */
export interface DbFiles {
  open(name: string): Promise<NativeSqlite>;
  remove(name: string): Promise<void>;
}

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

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
  if (!ID.test(who.userId) || !ID.test(who.deviceId)) throw new Error("bad account or device id");
  const name = `prism-${who.userId}.db`;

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
    wipe: async () => {
      await raw.closeAsync();
      await files.remove(name);
    },
  };
}
