import { deleteDatabaseAsync, openDatabaseAsync } from "expo-sqlite";
import type { DbFiles } from "./account-db";
import type { NativeSqlite } from "./native-db";

/**
 * Database files on the phone, through expo-sqlite. Android backups are off for the whole
 * app (app.json). An iCloud backup can restore a file on iOS, so openAccountDb checks the
 * device it was made for before trusting it.
 */
export const expoFiles: DbFiles = {
  open: async (name): Promise<NativeSqlite> => {
    const db = await openDatabaseAsync(name);
    return {
      execAsync: (sql) => db.execAsync(sql),
      runAsync: (sql, params) => db.runAsync(sql, [...params]),
      getAllAsync: (sql, params) => db.getAllAsync(sql, [...params]),
      closeAsync: () => db.closeAsync(),
    };
  },
  remove: (name) => deleteDatabaseAsync(name),
};
