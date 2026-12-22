import { env, exports } from "cloudflare:workers";
import { AuthSession } from "@prism/protocol";
import { uuidv7 } from "uuidv7";
import { describe, expect, it } from "vitest";
import { connectAccounts, REPORTS_A_DAY } from "../src/accounts";
import { finishDeletions, REPORT_KEEP_MS } from "../src/accounts/deletion";
import { makeLogger } from "../src/telemetry";
import { BASE, Device, ops } from "./helpers";

// Google requires a way to report an AI answer without leaving the app, and that we act on it.

function call(method: string, path: string, headers: Record<string, string>, body?: unknown) {
  return exports.default.fetch(`${BASE}${path}`, {
    method,
    headers: { "Content-Type": "application/json", "X-Prism-Request": "1", ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

async function signedIn() {
  const res = await call("POST", "/dev/sign-in", { Origin: BASE }, { subject: uuidv7() });
  const cookie = res.headers.getSetCookie()[0]?.split(";")[0] ?? "";
  const session = AuthSession.parse(await res.json());
  return { session, cookie, auth: { Authorization: `Bearer ${session.token}` } };
}

async function answered(session: AuthSession, model = "sim/echo", end = "done") {
  const d = await Device.connect(session);
  await d.hello();
  const create = ops.createThread(session.deviceId);
  if (create.type !== "thread.create") throw new Error("unreachable");
  const question = ops.append(
    session.deviceId,
    create.threadId,
    null,
    "What is the boiling point?",
  );
  if (question.type !== "message.append") throw new Error("unreachable");
  const start = ops.startRun(session.deviceId, create.threadId, question.message.id, model);
  if (start.type !== "run.start") throw new Error("unreachable");
  await d.push(create, question, start);
  await d.next(
    (m) =>
      m.type === "changes" &&
      m.changes.some((c) => c.op.type === "run.update" && c.op.status === end),
  );
  return { d, runId: start.runId, threadId: create.threadId, questionId: question.message.id };
}

async function stored(id: string) {
  const db = await connectAccounts(env.ACCOUNTS.connectionString);
  const { rows } = await db.query("SELECT * FROM content_reports WHERE id = $1", [id]);
  await db.end();
  return rows;
}

const report = (workspaceId: string, runId: string, more: object = {}) => ({
  id: uuidv7(),
  workspaceId,
  runId,
  reason: "wrong",
  ...more,
});

describe("reporting an answer", () => {
  it("keeps the question and answer as the server has them, with the reason and note", async () => {
    const me = await signedIn();
    const { runId } = await answered(me.session);
    const body = report(me.session.workspaceId, runId, {
      note: "Off by ten degrees",
      answer: "words the app made up",
    });
    const res = await call("POST", "/v1/reports", me.auth, body);
    expect(res.status).toBe(201);
    const [row] = await stored(body.id);
    expect(row).toMatchObject({
      user_id: me.session.userId,
      run_id: runId,
      model: "sim/echo",
      reason: "wrong",
      note: "Off by ten degrees",
      question: "What is the boiling point?",
      closed_at: null,
    });
    expect(row.answer).toContain("boiling point");
    expect(row.answer).not.toContain("made up");
  });

  it("records a repeated send once", async () => {
    const me = await signedIn();
    const { runId } = await answered(me.session);
    const body = report(me.session.workspaceId, runId);
    expect((await call("POST", "/v1/reports", me.auth, body)).status).toBe(201);
    expect((await call("POST", "/v1/reports", me.auth, body)).status).toBe(201);
    expect(await stored(body.id)).toHaveLength(1);
  });

  it("keeps one report per answer, and a few answers a day, so nobody can flood the inbox", async () => {
    const me = await signedIn();
    const { runId } = await answered(me.session);
    const first = report(me.session.workspaceId, runId);
    const again = report(me.session.workspaceId, runId, { reason: "hateful" });
    expect((await call("POST", "/v1/reports", me.auth, first)).status).toBe(201);
    expect((await call("POST", "/v1/reports", me.auth, again)).status).toBe(201);
    expect(await stored(again.id)).toEqual([]);

    const db = await connectAccounts(env.ACCOUNTS.connectionString);
    for (let i = 1; i < REPORTS_A_DAY; i++) {
      await db.query(
        `INSERT INTO content_reports (id, user_id, run_id, model, reason, question, answer)
         VALUES ($1, $2, $3, 'sim/echo', 'wrong', 'q', 'a')`,
        [uuidv7(), me.session.userId, uuidv7()],
      );
    }
    await db.end();
    const more = await answered(me.session);
    const extra = report(me.session.workspaceId, more.runId);
    expect((await call("POST", "/v1/reports", me.auth, extra)).status).toBe(429);
    expect(await stored(extra.id)).toEqual([]);
  });

  it("refuses an answer that isn't theirs, doesn't exist, or has no words", async () => {
    const me = await signedIn();
    const { runId } = await answered(me.session);
    const stranger = await signedIn();
    const theirs = report(me.session.workspaceId, runId);
    expect((await call("POST", "/v1/reports", stranger.auth, theirs)).status).toBe(404);
    const mine = report(stranger.session.workspaceId, runId);
    expect((await call("POST", "/v1/reports", stranger.auth, mine)).status).toBe(404);
    const failed = await answered(stranger.session, "sim/fail-early", "failed");
    const empty = report(stranger.session.workspaceId, failed.runId);
    expect((await call("POST", "/v1/reports", stranger.auth, empty)).status).toBe(404);
    expect((await call("POST", "/v1/reports", {}, theirs)).status).toBe(401);
  });

  it("goes when the account is deleted, and after its time is up", async () => {
    const me = await signedIn();
    const { runId } = await answered(me.session);
    const first = report(me.session.workspaceId, runId);
    await call("POST", "/v1/reports", me.auth, first);
    await finishDeletions(
      env as never,
      makeLogger(env as never, "test"),
      () => new Date(Date.now() + REPORT_KEEP_MS + 60_000),
    );
    expect(await stored(first.id)).toEqual([]);

    const second = report(me.session.workspaceId, runId);
    await call("POST", "/v1/reports", me.auth, second);
    await call("DELETE", `/v1/account?user=${me.session.userId}`, me.auth);
    expect(await stored(second.id)).toEqual([]);
  });
});

describe("a blocked account", () => {
  it("can still read, but gets no new answers", async () => {
    const me = await signedIn();
    const before = await answered(me.session);
    before.d.close();
    const db = await connectAccounts(env.ACCOUNTS.connectionString);
    await db.query("UPDATE users SET blocked_at = now() WHERE id = $1", [me.session.userId]);
    await db.end();

    const res = await call("POST", "/v1/auth/refresh", { Origin: BASE, Cookie: me.cookie });
    const session = AuthSession.parse(await res.json());
    const d = await Device.connect(session);
    await d.hello();
    expect((await d.snapshot()).messages.length).toBeGreaterThan(0);

    const next = ops.append(session.deviceId, before.threadId, before.questionId, "Another one");
    if (next.type !== "message.append") throw new Error("unreachable");
    const start = ops.startRun(session.deviceId, before.threadId, next.message.id);
    if (start.type !== "run.start") throw new Error("unreachable");
    await d.push(next);
    // Over the socket and over HTTP alike.
    await d.push(start);
    expect(d.changes().map((c) => c.op)).toContainEqual(
      expect.objectContaining({
        type: "run.update",
        runId: start.runId,
        status: "failed",
        error: expect.stringContaining("can't ask for new answers"),
      }),
    );
    const again = ops.startRun(session.deviceId, before.threadId, next.message.id);
    if (again.type !== "run.start") throw new Error("unreachable");
    const told = d.next(
      (m) =>
        m.type === "changes" &&
        m.changes.some(
          (c) =>
            c.op.type === "run.update" && c.op.runId === again.runId && c.op.status === "failed",
        ),
    );
    await call(
      "POST",
      `/v1/workspaces/${session.workspaceId}/changes`,
      { Authorization: `Bearer ${session.token}` },
      { ops: [again] },
    );
    await told;
  });
});
