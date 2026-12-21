import type { SqlValue } from "@prism/sync";

/**
 * Messages between a tab and its database worker, and between workers in different tabs.
 *
 * Only the leader worker (holder of the Web Lock) opens SQLite. Every other worker forwards
 * its tab's calls to the leader over a BroadcastChannel. Writes carry an id that the leader
 * records in the same transaction, so a call resent after the leader changed is never
 * applied twice (architecture D1).
 */

export type Call =
  /** One statement in its own transaction. Recorded under `rpcId` if it changed anything. */
  | { k: "atomic"; rpcId: string; sql: string; params: readonly SqlValue[] }
  /** `scratch`: always rolled back, so it may keep its undo journal in memory. */
  | { k: "begin"; tx: string; scratch?: boolean }
  | { k: "exec"; tx: string; sql: string; params: readonly SqlValue[] }
  /** Records `rpcId` and commits. */
  | { k: "commit"; tx: string; rpcId: string }
  | { k: "rollback"; tx: string }
  /** After losing the answer to a commit: did it happen? */
  | { k: "committed"; rpcId: string }
  /** Signing out: close and delete this account's database. Every later call fails. */
  | { k: "wipe" };

export type Storage = "opfs" | "memory";

export interface ErrorShape {
  name: string;
  message: string;
}

/** Tab → its worker. `open` comes first and names the account whose database this is. */
export type ToWorker = { t: "open"; account: string } | { t: "call"; id: number; call: Call };

/** Worker → its tab. */
export type FromWorker =
  | { t: "result"; id: number; ok: true; value: unknown }
  | { t: "result"; id: number; ok: false; error: ErrorShape }
  | {
      t: "role";
      role: "leader" | "follower";
      storage: Storage | null;
      /** Why OPFS couldn't be used, when storage is memory. No user data. */
      fallbackReason: string | null;
    };

/** Between workers. `leader` names the leader instance a call was meant for. */
export type Bus =
  | { t: "who" }
  | { t: "leader"; leader: string; storage: Storage }
  | { t: "call"; from: string; id: number; leader: string; call: Call }
  | { t: "reply"; to: string; id: number; ok: true; value: unknown }
  | { t: "reply"; to: string; id: number; ok: false; error: ErrorShape };

/** Each account has its own storage pool, leader and channel, so two never share one. */
export const channelFor = (account: string) => `prism-db:${account}`;
export const lockFor = (account: string) => `prism-db-leader:${account}`;
export const poolFor = (account: string) => `prism-${account}`;
/** Account ids are UUIDs; anything else never reaches a file name. */
export const ACCOUNT = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** The transaction belonged to a leader that is gone. The caller runs it again. */
export const TX_LOST = "TxLost";
