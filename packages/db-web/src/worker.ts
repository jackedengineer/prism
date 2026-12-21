/// <reference lib="webworker" />
import sqlite3InitModule from "@sqlite.org/sqlite-wasm";
import { Engine, type RawDb } from "./engine";
import {
  ACCOUNT,
  type Bus,
  type Call,
  channelFor,
  type ErrorShape,
  type FromWorker,
  lockFor,
  poolFor,
  type Storage,
  type ToWorker,
  TX_LOST,
} from "./protocol";

/**
 * One per tab. Waits for the leader lock; while it holds it, it owns the database and
 * serves every tab. Until then it forwards its own tab's calls to whichever worker leads.
 */
declare const self: DedicatedWorkerGlobalScope;

const me = crypto.randomUUID();
const LOCAL = `local:${me}`;

/** Set by the tab's first message; until then nothing else arrives. */
let account = "";
let bus: BroadcastChannel;
let engine: Engine | null = null;
let storage: Storage | null = null;
/** Closes and deletes the open file. Null for an in-memory database. */
let removeFile: (() => Promise<unknown>) | null = null;
let wiped = false;
/** The leader this worker currently forwards to. */
let leader: string | null = null;

interface Pending {
  call: Call;
  resolve: (v: unknown) => void;
  reject: (e: ErrorShape) => void;
  sentTo: string | null;
}
const pending = new Map<number, Pending>();
let nextId = 1;

const post = (m: FromWorker) => self.postMessage(m);

self.onmessage = (e: MessageEvent<ToWorker>) => {
  const m = e.data;
  if (m.t === "open") {
    if (!account && ACCOUNT.test(m.account)) start(m.account);
    return;
  }
  handleLocal(m.call).then(
    (value) => post({ t: "result", id: m.id, ok: true, value }),
    (error: unknown) => post({ t: "result", id: m.id, ok: false, error: shape(error) }),
  );
};

function handleLocal(call: Call): Promise<unknown> {
  if (engine) return serve(LOCAL, call);
  return forward(call);
}

/** Leader only: one call from a tab. */
async function serve(from: string, call: Call): Promise<unknown> {
  if (wiped || !engine) throw { name: "Wiped", message: "This account's data was removed." };
  if (call.k !== "wipe") return engine.handle(from, call);
  wiped = true;
  await removeFile?.();
  return undefined;
}

/** Sends a call to the leader. Transaction calls fail if the leader changes meanwhile. */
function forward(call: Call): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { call, resolve, reject, sentTo: null });
    send(id);
  });
}

function send(id: number): void {
  const p = pending.get(id);
  if (!p) return;
  if (engine) {
    // We became the leader while it waited.
    pending.delete(id);
    serve(LOCAL, p.call).then(p.resolve, (e: unknown) => p.reject(shape(e)));
    return;
  }
  if (!leader) return; // Sent when a leader announces itself.
  p.sentTo = leader;
  bus.postMessage({ t: "call", from: me, id, leader, call: p.call } satisfies Bus);
}

/** The leader changed: resend what is safe to resend, fail transaction calls. */
function onLeaderChanged(): void {
  for (const [id, p] of pending) {
    if (p.sentTo === null) {
      send(id);
    } else if (p.call.k === "atomic" || p.call.k === "committed") {
      // Safe: the new leader returns the recorded result if it was applied.
      send(id);
    } else {
      pending.delete(id);
      p.reject({ name: TX_LOST, message: "The database owner changed." });
    }
  }
}

function onBus(e: MessageEvent<Bus>): void {
  const m = e.data;
  switch (m.t) {
    case "who":
      if (engine && storage) bus.postMessage({ t: "leader", leader: me, storage } satisfies Bus);
      return;
    case "leader":
      if (m.leader === me || m.leader === leader) return;
      leader = m.leader;
      onLeaderChanged();
      return;
    case "call": {
      if (!engine || m.leader !== me) return;
      serve(m.from, m.call).then(
        (value) =>
          bus.postMessage({ t: "reply", to: m.from, id: m.id, ok: true, value } satisfies Bus),
        (error: unknown) =>
          bus.postMessage({
            t: "reply",
            to: m.from,
            id: m.id,
            ok: false,
            error: shape(error),
          } satisfies Bus),
      );
      return;
    }
    case "reply": {
      if (m.to !== me) return;
      const p = pending.get(m.id);
      if (!p) return;
      pending.delete(m.id);
      if (m.ok) p.resolve(m.value);
      else p.reject(m.error);
      return;
    }
  }
}

function start(name: string): void {
  account = name;
  bus = new BroadcastChannel(channelFor(account));
  bus.onmessage = onBus;
  post({ t: "role", role: "follower", storage: null, fallbackReason: null });
  bus.postMessage({ t: "who" } satisfies Bus);
  // Held for the life of this worker; released by the browser when the tab closes.
  void navigator.locks.request(lockFor(account), lead);
}

async function lead(): Promise<never> {
  const opened = await openDatabase();
  engine = new Engine(opened.db);
  storage = opened.storage;
  removeFile = opened.remove;
  leader = me;
  post({ t: "role", role: "leader", storage, fallbackReason: opened.fallbackReason });
  bus.postMessage({ t: "leader", leader: me, storage } satisfies Bus);
  // Calls forwarded to the old leader that never got an answer.
  onLeaderChanged();
  return new Promise<never>(() => {});
}

const OPEN_ATTEMPTS = 8;

/**
 * Opens the OPFS database, only while holding the lock. A failed start never deletes the
 * pool (`preserveOnInitFailure`): the previous leader's handles may simply not be released
 * yet, so retry with increasing waits before falling back to memory.
 */
async function openDatabase(): Promise<{
  db: RawDb;
  storage: Storage;
  fallbackReason: string | null;
  remove: (() => Promise<unknown>) | null;
}> {
  const sqlite3 = await sqlite3InitModule();
  let lastError: unknown = null;
  for (let attempt = 0; attempt < OPEN_ATTEMPTS; attempt++) {
    try {
      // forceReinitIfPreviouslyFailed exists in 3.55 but is missing from its type declarations.
      const options: Parameters<typeof sqlite3.installOpfsSAHPoolVfs>[0] & {
        forceReinitIfPreviouslyFailed?: boolean;
      } = {
        // One pool (an OPFS directory) per account: a pool is held by one worker at a time,
        // and two accounts may be open in two tabs.
        name: poolFor(account),
        preserveOnInitFailure: true,
        forceReinitIfPreviouslyFailed: attempt > 0,
      };
      const pool = await sqlite3.installOpfsSAHPoolVfs(options);
      const db = new pool.OpfsSAHPoolDb("/prism.sqlite3");
      db.exec("PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON;");
      const remove = async () => {
        db.close();
        await pool.removeVfs();
      };
      return { db: db as unknown as RawDb, storage: "opfs", fallbackReason: null, remove };
    } catch (err) {
      lastError = err;
      if (String(err).includes("Missing required OPFS APIs")) break;
      await new Promise((r) => setTimeout(r, 100 * 2 ** attempt));
    }
  }
  return {
    db: new sqlite3.oo1.DB(":memory:") as unknown as RawDb,
    storage: "memory",
    fallbackReason: shape(lastError).message,
    remove: null,
  };
}

function shape(err: unknown): ErrorShape {
  if (err && typeof err === "object" && "name" in err && "message" in err) {
    return { name: String(err.name), message: String(err.message) };
  }
  return { name: "Error", message: String(err) };
}
