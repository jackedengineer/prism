import { runInDurableObject } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { AccountDeletion, AccountInfo, AuthSession } from "@prism/protocol";
import { decodeJwt } from "jose";
import { uuidv7 } from "uuidv7";
import { describe, expect, it } from "vitest";
import { Accounts, connectAccounts } from "../src/accounts";
import { finishDeletions, TOMBSTONE_KEEP_MS } from "../src/accounts/deletion";
import { identityKey } from "../src/accounts/former";
import { makeLogger } from "../src/telemetry";
import { BASE, Device, ops } from "./helpers";

// Google and Apple both require deleting an account from the app and from a web page, with
// everything in it. These tests look in every place data is stored, not just the ones we
// remembered: every Postgres table that names a person, and the whole storage of each object.

const DAY = 24 * 60 * 60 * 1000;

function call(method: string, path: string, headers: Record<string, string>, body?: unknown) {
  return exports.default.fetch(`${BASE}${path}`, {
    method,
    headers: { "Content-Type": "application/json", "X-Prism-Request": "1", ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

async function person(subject = uuidv7()) {
  const res = await call("POST", "/dev/sign-in", { Origin: BASE }, { subject });
  const session = AuthSession.parse(await res.json());
  const cookie = res.headers.getSetCookie()[0]?.split(";")[0] ?? "";
  return { subject, cookie, session, auth: { Authorization: `Bearer ${session.token}` } };
}

type Person = Awaited<ReturnType<typeof person>>;
/** As the apps do: signed in, and naming the account the person was shown. */
const deleteAccount = (who: Person, headers: Record<string, string> = who.auth) =>
  call("DELETE", `/v1/account?user=${who.session.userId}`, headers);

async function askQuestion(d: Device, model = "sim/echo", text = "A private question") {
  const { deviceId } = d.session;
  const create = ops.createThread(deviceId);
  if (create.type !== "thread.create") throw new Error("unreachable");
  const question = ops.append(deviceId, create.threadId, null, text);
  if (question.type !== "message.append") throw new Error("unreachable");
  const start = ops.startRun(deviceId, create.threadId, question.message.id, model);
  if (start.type !== "run.start") throw new Error("unreachable");
  await d.push(create, question, start);
  return start.runId;
}

const finished = (d: Device, runId: string) =>
  d.next(
    (m) =>
      m.type === "changes" &&
      m.changes.some(
        (c) => c.op.type === "run.update" && c.op.runId === runId && c.op.status === "done",
      ),
  );

/** Everything an object still holds: its tables and its key-value entries. */
async function leftIn(stub: DurableObjectStub): Promise<{ tables: string[]; keys: string[] }> {
  return runInDurableObject(stub, async (_i, state) => ({
    tables: state.storage.sql
      .exec<{ name: string }>(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_cf\\_%' ESCAPE '\\' AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\'",
      )
      .toArray()
      .map((r) => r.name),
    keys: [...(await state.storage.list()).keys()],
  }));
}

/** Rows in every table that points at a person, found from the database itself. */
async function rowsAbout(userId: string): Promise<Record<string, number>> {
  const db = await connectAccounts(env.ACCOUNTS.connectionString);
  try {
    const { rows } = await db.query<{ table_name: string }>(
      "SELECT table_name FROM information_schema.columns WHERE table_schema = 'public' AND column_name = 'user_id'",
    );
    const out: Record<string, number> = {};
    for (const { table_name } of rows) {
      const n = await db.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM "${table_name}" WHERE user_id = $1`,
        [userId],
      );
      if (n.rows[0]?.n) out[table_name] = n.rows[0].n;
    }
    return out;
  } finally {
    await db.end();
  }
}

describe("deleting an account", () => {
  it("removes the person's content and sign-in details everywhere they are stored", async () => {
    const me = await person();
    const d = await Device.connect(me.session);
    await d.hello();
    const runId = await askQuestion(d);
    await finished(d, runId);

    const res = await deleteAccount(me);
    expect(res.status).toBe(200);
    expect(AccountDeletion.parse(await res.json())).toEqual({ status: "deleted" });

    expect(await leftIn(env.WORKSPACE.getByName(me.session.workspaceId))).toEqual({
      tables: [],
      keys: ["gone"],
    });
    expect(await leftIn(env.RUN.getByName(runId))).toEqual({ tables: [], keys: ["gone"] });

    // What stays is random ids and dates, so the deletion can be proved and repeated after a
    // restore. No email, no Google id. A new table that names a person fails here until
    // deletion covers it.
    const left = await rowsAbout(me.session.userId);
    expect(Object.keys(left).sort()).toEqual([
      "audit_events",
      "devices",
      "memberships",
      "sessions",
    ]);
    const db = await connectAccounts(env.ACCOUNTS.connectionString);
    const { rows } = await db.query(
      `SELECT u.deleted_at IS NOT NULL AS deleted, u.purged_at IS NOT NULL AS purged,
              bool_and(s.revoked_at IS NOT NULL) AS signed_out
       FROM users u JOIN sessions s ON s.user_id = u.id WHERE u.id = $1 GROUP BY u.id`,
      [me.session.userId],
    );
    await db.end();
    expect(rows).toEqual([{ deleted: true, purged: true, signed_out: true }]);
  });

  it("stops an answer that is being written, and keeps nothing of it", async () => {
    const me = await person();
    const d = await Device.connect(me.session);
    await d.hello();
    const runId = await askQuestion(d, "sim/stall");
    await d.next(
      (m) =>
        m.type === "changes" &&
        m.changes.some((c) => c.op.type === "run.update" && c.op.status === "running"),
    );
    expect((await deleteAccount(me)).status).toBe(200);
    await scheduler.wait(800); // past the point where the answer would have been saved
    expect(await leftIn(env.RUN.getByName(runId))).toEqual({ tables: [], keys: ["gone"] });
    expect((await leftIn(env.WORKSPACE.getByName(me.session.workspaceId))).tables).toEqual([]);
  });

  it("disconnects other devices and refuses them, even with a token that is still valid", async () => {
    const me = await person();
    const other = await Device.connect(me.session);
    await other.hello();
    const runId = await askQuestion(other);
    await finished(other, runId);
    const closed = new Promise<number>((r) =>
      other.ws.addEventListener("close", (e) => r(e.code), { once: true }),
    );
    const told = other.next((m) => m.type === "error");

    await deleteAccount(me);

    expect(await told).toMatchObject({ error: { code: "unauthorized", action: "sign_in" } });
    expect(await closed).toBe(4401);

    const path = `/v1/workspaces/${me.session.workspaceId}`;
    expect((await call("GET", `${path}/snapshot`, me.auth)).status).toBe(401);
    const thread = ops.createThread(me.session.deviceId);
    expect((await call("POST", `${path}/changes`, me.auth, { ops: [thread] })).status).toBe(401);
    const socket = await exports.default.fetch(`${BASE}${path}/sync`, {
      headers: {
        Upgrade: "websocket",
        "Sec-WebSocket-Protocol": `prism.v1, prism.auth.${me.session.token}`,
      },
    });
    expect(socket.status).toBe(401);
    expect((await call("GET", `/v1/runs/${runId}/events`, me.auth)).status).toBe(404);
    // None of those attempts brought the workspace back.
    expect(await leftIn(env.WORKSPACE.getByName(me.session.workspaceId))).toEqual({
      tables: [],
      keys: ["gone"],
    });
  });

  it("tells a signed-in device that its account is gone, so it can erase its own copy", async () => {
    const me = await person();
    await deleteAccount(me);
    const res = await call("POST", "/v1/auth/refresh", { Origin: BASE, Cookie: me.cookie });
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ error: { code: "account_deleted" } });
  });

  it("leaves the browser its cookie, so an erase that was cut off is asked for again", async () => {
    const me = await person();
    expect((await deleteAccount(me)).headers.getSetCookie()).toEqual([]);
    for (let i = 0; i < 2; i++) {
      const res = await call("POST", "/v1/auth/refresh", { Origin: BASE, Cookie: me.cookie });
      expect(res.headers.getSetCookie()).toEqual([]);
      expect(await res.json()).toMatchObject({ error: { code: "account_deleted" } });
    }
    const out = await call("POST", "/v1/auth/sign-out", { Origin: BASE, Cookie: me.cookie });
    expect(out.headers.getSetCookie().join()).toContain("Max-Age=0");
  });

  it("gives the same person a new, empty account if they sign in again", async () => {
    const me = await person();
    await deleteAccount(me);
    const again = await person(me.subject);
    expect(again.session.userId).not.toBe(me.session.userId);
    expect(again.session.workspaceId).not.toBe(me.session.workspaceId);
  });

  it("can be asked twice", async () => {
    const me = await person();
    expect((await deleteAccount(me)).status).toBe(200);
    expect(await (await deleteAccount(me)).json()).toEqual({ status: "deleted" });
  });

  it("needs the person's own token and our header", async () => {
    const me = await person();
    expect((await deleteAccount(me, {})).status).toBe(401);
    expect((await deleteAccount(me, { ...me.auth, "X-Prism-Request": "0" })).status).toBe(403);
    expect((await deleteAccount(me, { ...me.auth, Origin: "https://evil.example" })).status).toBe(
      403,
    );
    expect((await call("GET", "/v1/account", me.auth)).status).toBe(200);
  });
});

describe("deleting the right account", () => {
  it("refuses when the browser is signed in to another account than the one on screen", async () => {
    const shown = await person();
    const signedIn = await person();
    expect((await deleteAccount(shown, signedIn.auth)).status).toBe(409);
    expect((await call("DELETE", "/v1/account", signedIn.auth)).status).toBe(400);
    for (const p of [shown, signedIn]) {
      expect((await call("GET", "/v1/account", p.auth)).status).toBe(200);
    }
  });
});

describe("what deleting an account doesn't undo", () => {
  const sql = async (text: string, values: unknown[]) => {
    const db = await connectAccounts(env.ACCOUNTS.connectionString);
    const { rows } = await db.query(text, values);
    await db.end();
    return rows;
  };
  const access = (p: Person) => decodeJwt(p.session.token);
  const spentToday = (p: Person) =>
    env.WORKSPACE.getByName(p.session.workspaceId).spentOn(new Date().toISOString().slice(0, 10));
  const spend = (p: Person, micros: number) =>
    env.WORKSPACE.getByName(p.session.workspaceId).carrySpend(
      new Date().toISOString().slice(0, 10),
      micros,
    );

  it("a block: the same Google account comes back blocked", async () => {
    const me = await person();
    await sql("UPDATE users SET blocked_at = now() WHERE id = $1", [me.session.userId]);
    await deleteAccount(me);
    const again = await person(me.subject);
    expect(again.session.userId).not.toBe(me.session.userId);
    expect(access(again)).toMatchObject({ blk: true });
    expect(access(await person())).not.toHaveProperty("blk");
  });

  it("today's spending: a new account starts from what the old one used", async () => {
    const me = await person();
    await spend(me, 400_000);
    await deleteAccount(me);
    const again = await person(me.subject);
    expect(await spentToday(again)).toBe(400_000);
    // Signing in once more must not add it twice, nor lower what was used since.
    await spend(again, 700_000);
    await person(me.subject);
    expect(await spentToday(again)).toBe(700_000);
    expect(await spentToday(await person())).toBe(0);
  });

  it("keeps only a scrambled id for this, and no longer than it is needed", async () => {
    const honest = await person();
    const blocked = await person();
    await sql("UPDATE users SET blocked_at = now() WHERE id = $1", [blocked.session.userId]);
    await deleteAccount(honest);
    await deleteAccount(blocked);
    const kept = async () =>
      (await sql("SELECT * FROM former_identities", [])).map((r) => JSON.stringify(r));
    const both = await kept();
    expect(both.length).toBeGreaterThanOrEqual(2);
    expect(both.join()).not.toContain(honest.subject);
    expect(both.join()).not.toContain(blocked.session.userId);

    const log = makeLogger(env as never, "test");
    await finishDeletions(env as never, log, () => new Date(Date.now() + 3 * DAY));
    expect((await kept()).every((r) => !r.includes('"blocked_at":null'))).toBe(true);
    expect((await person(blocked.subject)).session.token).toBeTruthy();
    await finishDeletions(env as never, log, () => new Date(Date.now() + 366 * DAY));
    expect(await kept()).toEqual([]);
  });
});

describe("after the accounts database is restored from a backup", () => {
  it("deletes an account again as soon as one of its devices turns up", async () => {
    const me = await person();
    await env.WORKSPACE.getByName(me.session.workspaceId).erase(); // as its deletion left it
    const path = `/v1/workspaces/${me.session.workspaceId}/snapshot`;
    expect((await call("GET", path, me.auth)).status).toBe(401);
    const res = await call("POST", "/v1/auth/refresh", { Origin: BASE, Cookie: me.cookie });
    expect(await res.json()).toMatchObject({ error: { code: "account_deleted" } });
    // And signing in gives a fresh account that works.
    const again = await person(me.subject);
    const fresh = `/v1/workspaces/${again.session.workspaceId}/snapshot`;
    expect((await call("GET", fresh, again.auth)).status).toBe(200);
  });

  it("does the same for a device that connects by socket", async () => {
    const me = await person();
    await env.WORKSPACE.getByName(me.session.workspaceId).erase();
    await expect(Device.connect(me.session)).rejects.toThrow();
    const res = await call("POST", "/v1/auth/refresh", { Origin: BASE, Cookie: me.cookie });
    expect(await res.json()).toMatchObject({ error: { code: "account_deleted" } });
  });
});

describe("the hourly job", () => {
  const log = makeLogger(env as never, "test");

  it("finishes a deletion that was cut off after it was recorded", async () => {
    const me = await person();
    const d = await Device.connect(me.session);
    await d.hello();
    const runId = await askQuestion(d);
    await finished(d, runId);
    const db = await connectAccounts(env.ACCOUNTS.connectionString);
    await new Accounts(db).deleteAccount(me.session.userId, identityKey(env.AUTH_SECRET), 0); // and the Worker stops here

    await finishDeletions(env as never, log);

    expect((await leftIn(env.WORKSPACE.getByName(me.session.workspaceId))).tables).toEqual([]);
    const { rows } = await db.query("SELECT purged_at FROM users WHERE id = $1", [
      me.session.userId,
    ]);
    await db.end();
    expect(rows[0]?.purged_at).toBeInstanceOf(Date);
  });

  it("removes the empty record once backups of the content have expired", async () => {
    const me = await person();
    await deleteAccount(me);
    const later = (ms: number) => () => new Date(Date.now() + ms);

    await finishDeletions(env as never, log, later(TOMBSTONE_KEEP_MS - DAY));
    expect(await rowsAbout(me.session.userId)).toHaveProperty("sessions");

    await finishDeletions(env as never, log, later(TOMBSTONE_KEEP_MS + DAY));
    expect(await rowsAbout(me.session.userId)).toEqual({});
    const db = await connectAccounts(env.ACCOUNTS.connectionString);
    const { rows } = await db.query(
      "SELECT (SELECT count(*)::int FROM users WHERE id = $1) AS users, (SELECT count(*)::int FROM workspaces WHERE id = $2) AS workspaces",
      [me.session.userId, me.session.workspaceId],
    );
    await db.end();
    expect(rows).toEqual([{ users: 0, workspaces: 0 }]);
  });
});

describe("GET /v1/account", () => {
  it("says which account is signed in", async () => {
    const me = await person();
    const res = await call("GET", "/v1/account", me.auth);
    expect(AccountInfo.parse(await res.json())).toMatchObject({ provider: "dev", email: null });
    expect((await call("GET", "/v1/account", {})).status).toBe(401);
  });
});
