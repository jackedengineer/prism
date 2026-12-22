import { env } from "cloudflare:workers";
import { uuidv7 } from "uuidv7";
import { describe, expect, it } from "vitest";
import { Accounts, APP_SESSION_GRACE_MS, connectAccounts, SESSION_GRACE_MS } from "../src/accounts";
import { identityKey } from "../src/accounts/former";

const key = identityKey("a-test-secret-of-at-least-32-characters");

/** A clock the test moves by hand. */
function clock(start = Date.parse("2026-12-21T10:00:00Z")) {
  let t = start;
  return { now: () => new Date(t), advance: (ms: number) => (t += ms) };
}

async function accounts(c = clock()) {
  const db = await connectAccounts(env.ACCOUNTS.connectionString);
  return { accounts: new Accounts(db, c.now), db, c };
}

const google = (subject = uuidv7()) => ({
  provider: "google" as const,
  subject,
  email: "person@example.com",
  emailVerified: true,
  platform: "web" as const,
});

describe("accounts", () => {
  it("creates a user, device, personal workspace and session on first sign-in", async () => {
    const { accounts: a, db } = await accounts();
    const s = await a.signIn(google(), key);
    expect(s.isNewUser).toBe(true);
    expect(s.workspaceIds).toHaveLength(1);
    const { rows } = await db.query(
      "SELECT role FROM memberships WHERE user_id = $1 AND workspace_id = $2",
      [s.userId, s.workspaceIds[0]],
    );
    expect(rows).toEqual([{ role: "owner" }]);
    await db.end();
  });

  it("signs the same person into the same account and keeps their device", async () => {
    const { accounts: a, db } = await accounts();
    const who = google();
    const first = await a.signIn(who, key);
    const again = await a.signIn({ ...who, deviceId: first.deviceId }, key);
    expect(again).toMatchObject({
      isNewUser: false,
      userId: first.userId,
      deviceId: first.deviceId,
      workspaceIds: first.workspaceIds,
    });
    expect(again.refreshToken).not.toBe(first.refreshToken);
    await db.end();
  });

  it("never reuses another account's device", async () => {
    const { accounts: a, db } = await accounts();
    const mine = await a.signIn(google(), key);
    const theirs = await a.signIn({ ...google(), deviceId: mine.deviceId }, key);
    expect(theirs.deviceId).not.toBe(mine.deviceId);
    await db.end();
  });

  it("stores only a hash of each refresh token", async () => {
    const { accounts: a, db } = await accounts();
    const s = await a.signIn(google(), key);
    const { rows } = await db.query<{ hex: string }>(
      "SELECT encode(token_hash, 'hex') AS hex FROM sessions WHERE id = $1",
      [s.sessionId],
    );
    expect(rows[0]?.hex).toHaveLength(64);
    expect(rows[0]?.hex).not.toContain(Buffer.from(s.refreshToken).toString("hex"));
    await db.end();
  });

  it("rotates the refresh token on each use", async () => {
    const { accounts: a, db } = await accounts();
    const s = await a.signIn(google(), key);
    const r = await a.refresh(s.refreshToken);
    expect(r).toMatchObject({
      userId: s.userId,
      deviceId: s.deviceId,
      workspaceIds: s.workspaceIds,
    });
    expect(r.refreshToken).toBeTruthy();
    expect(r.refreshToken).not.toBe(s.refreshToken);
    const r2 = await a.refresh(r.refreshToken ?? "");
    expect(r2.refreshToken).toBeTruthy();
    await db.end();
  });

  it("lets a second tab use the previous token for a few seconds without rotating again", async () => {
    const c = clock();
    const { accounts: a, db } = await accounts(c);
    const s = await a.signIn(google(), key);
    const first = await a.refresh(s.refreshToken);
    c.advance(SESSION_GRACE_MS - 1000);
    const racing = await a.refresh(s.refreshToken);
    expect(racing).toMatchObject({ userId: s.userId, refreshToken: null });
    // The newer token still works: the race didn't revoke anything.
    expect((await a.refresh(first.refreshToken ?? "")).refreshToken).toBeTruthy();
    await db.end();
  });

  it("revokes the session when an old token comes back after the grace period", async () => {
    const c = clock();
    const { accounts: a, db } = await accounts(c);
    const s = await a.signIn(google(), key);
    const newer = await a.refresh(s.refreshToken);
    c.advance(SESSION_GRACE_MS + 1000);
    await expect(a.refresh(s.refreshToken)).rejects.toMatchObject({
      body: { code: "unauthorized" },
    });
    // Whoever holds the newer token is signed out too: one of the two is not the owner.
    await expect(a.refresh(newer.refreshToken ?? "")).rejects.toMatchObject({
      body: { code: "unauthorized" },
    });
    const { rows } = await db.query(
      "SELECT kind FROM audit_events WHERE session_id = $1 ORDER BY id",
      [s.sessionId],
    );
    expect(rows.map((r) => r.kind)).toEqual(["sign_in", "refresh_reused"]);
    await db.end();
  });

  it("refuses a token after sign-out, after expiry, and one it never issued", async () => {
    const c = clock();
    const { accounts: a, db } = await accounts(c);
    const out = await a.signIn(google(), key);
    await a.signOut(out.refreshToken);
    await expect(a.refresh(out.refreshToken)).rejects.toMatchObject({
      body: { code: "unauthorized" },
    });

    const old = await a.signIn(google(), key);
    c.advance(31 * 24 * 3600 * 1000);
    await expect(a.refresh(old.refreshToken)).rejects.toMatchObject({
      body: { code: "unauthorized" },
    });

    await expect(a.refresh("not-a-token")).rejects.toMatchObject({
      body: { code: "unauthorized" },
    });
    await db.end();
  });

  it("signs out quietly when the token is already gone", async () => {
    const { accounts: a, db } = await accounts();
    await expect(a.signOut("not-a-token")).resolves.toBeUndefined();
    await db.end();
  });
});

describe("phone sign-in codes", () => {
  it("needs a web sign-in from the last five minutes on a device that is still signed in", async () => {
    const { accounts: a, db, c } = await accounts();
    const web = await a.signIn(google(), key);
    const ask = () =>
      a.createAppCode({
        userId: web.userId,
        deviceId: web.deviceId,
        challenge: "c".repeat(43),
        redirect: "prism://auth",
      });
    await expect(ask()).resolves.toMatchObject({ code: expect.any(String) });
    c.advance(5 * 60_000 + 1);
    await expect(ask()).rejects.toMatchObject({ body: { code: "unauthorized" } });
    await a.signIn({ ...google(), subject: "unused" }, key); // someone else signing in changes nothing
    await db.end();
  });

  it("won't make a code for a device that was signed out", async () => {
    const { accounts: a, db } = await accounts();
    const web = await a.signIn(google(), key);
    await a.signOut(web.refreshToken);
    await expect(
      a.createAppCode({
        userId: web.userId,
        deviceId: web.deviceId,
        challenge: "c".repeat(43),
        redirect: "prism://auth",
      }),
    ).rejects.toMatchObject({ body: { code: "unauthorized" } });
    await db.end();
  });

  async function challengeFor(verifier: string) {
    const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
    return btoa(String.fromCharCode(...new Uint8Array(d)))
      .replaceAll("+", "-")
      .replaceAll("/", "_")
      .replace(/=+$/, "");
  }
  const verifier = "v".repeat(43);

  it("expires a code after 60 seconds", async () => {
    const { accounts: a, db, c } = await accounts();
    const web = await a.signIn(google(), key);
    const { code } = await a.createAppCode({
      userId: web.userId,
      deviceId: web.deviceId,
      challenge: await challengeFor(verifier),
      redirect: "prism://auth",
    });
    c.advance(61_000);
    await expect(
      a.redeemAppCode({ code, verifier, redirect: "prism://auth", platform: "ios" }),
    ).rejects.toMatchObject({ body: { code: "unauthorized" } });
    await db.end();
  });

  it("records the handoff in the audit log, ids only", async () => {
    const { accounts: a, db } = await accounts();
    const web = await a.signIn(google(), key);
    const { code } = await a.createAppCode({
      userId: web.userId,
      deviceId: web.deviceId,
      challenge: await challengeFor(verifier),
      redirect: "prism://auth",
    });
    const app = await a.redeemAppCode({
      code,
      verifier,
      redirect: "prism://auth",
      platform: "ios",
    });
    const { rows } = await db.query(
      "SELECT kind, device_id FROM audit_events WHERE user_id = $1 ORDER BY id",
      [web.userId],
    );
    expect(rows).toEqual([
      { kind: "sign_in", device_id: web.deviceId },
      { kind: "app_sign_in", device_id: app.deviceId },
    ]);
    await db.end();
  });
});

describe("app refresh", () => {
  it("reissues inside the grace period, so a lost answer doesn't sign the phone out", async () => {
    const { accounts: a, db, c } = await accounts();
    const s = await a.signIn({ ...google(), platform: "android" }, key);
    await a.refresh(s.refreshToken, { reissue: true }); // the answer never arrived
    c.advance(45_000); // the app gave up after 30 s and tried again
    const retry = await a.refresh(s.refreshToken, { reissue: true });
    expect(retry.refreshToken).toEqual(expect.any(String));
    c.advance(APP_SESSION_GRACE_MS * 3);
    await expect(a.refresh(retry.refreshToken as string, { reissue: true })).resolves.toMatchObject(
      {
        sessionId: s.sessionId,
      },
    );
    await db.end();
  });

  it("still treats an old token after the grace period as stolen", async () => {
    const { accounts: a, db, c } = await accounts();
    const s = await a.signIn({ ...google(), platform: "android" }, key);
    await a.refresh(s.refreshToken, { reissue: true });
    c.advance(APP_SESSION_GRACE_MS + 1);
    await expect(a.refresh(s.refreshToken, { reissue: true })).rejects.toMatchObject({
      body: { code: "unauthorized" },
    });
    await db.end();
  });
});
