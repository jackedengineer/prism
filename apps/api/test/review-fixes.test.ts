import { runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { type ClientOp, PROTOCOL_VERSION } from "@prism/protocol";
import { uuidv7 } from "uuidv7";
import { describe, expect, it } from "vitest";
import { issueToken } from "../src/auth";
import type { AppEnv } from "../src/env";
import { BASE, Device, ops, type Session, signIn } from "./helpers";

/** In tests the Run object is a class in this Worker (test/worker.ts), so its methods are typed. */
const RUN = (env as unknown as AppEnv).RUN;

async function thread(d: Device, s: Session) {
  const threadId = uuidv7();
  const q = ops.append(s.deviceId, threadId, null, "secret question text");
  await d.push(ops.createThread(s.deviceId, threadId), q);
  return { threadId, questionId: q.type === "message.append" ? q.message.id : "" };
}

async function postChanges(s: Session, list: ClientOp[]) {
  const res = await exports.default.fetch(`${BASE}/v1/workspaces/${s.workspaceId}/changes`, {
    method: "POST",
    headers: { Authorization: `Bearer ${s.token}` },
    body: JSON.stringify({ ops: list }),
  });
  expect(res.status).toBe(200);
  return res.json<{ results: { ok: boolean }[] }>();
}

describe("fixes from the step 1 review", () => {
  it("rejects a second run that reuses an answer id, and still applies the rest of the batch", async () => {
    const s = await signIn();
    const d = await Device.connect(s);
    await d.hello();
    const { threadId, questionId } = await thread(d, s);
    const first = ops.startRun(s.deviceId, threadId, questionId, "sim/stall");
    const clash = {
      ...ops.startRun(s.deviceId, threadId, questionId),
      answerMessageId: first.type === "run.start" ? first.answerMessageId : "",
    };
    const after = ops.createThread(s.deviceId);
    const replies = await d.push(first, clash as ClientOp, after);
    expect(replies.map((r) => r.type)).toEqual(["ack", "reject", "ack"]);
    d.close();
  });

  it("rejects a message that takes the id reserved for a running answer", async () => {
    const s = await signIn();
    const d = await Device.connect(s);
    await d.hello();
    const { threadId, questionId } = await thread(d, s);
    const run = ops.startRun(s.deviceId, threadId, questionId, "sim/stall");
    await d.push(run);
    const answerId = run.type === "run.start" ? run.answerMessageId : "";
    const [r] = await d.push(ops.append(s.deviceId, threadId, questionId, "x", answerId));
    expect(r).toMatchObject({ type: "reject", error: { code: "conflict" } });
    d.close();
  });

  it("tells a device it is caught up when the missing changes fill whole pages", async () => {
    const s = await signIn();
    for (let i = 0; i < 6; i++) {
      await postChanges(
        s,
        Array.from({ length: i === 5 ? 1 : 100 }, () => ops.createThread(s.deviceId)),
      );
    }
    const other = await signIn({ workspaceId: s.workspaceId, userId: s.userId });
    const d = await Device.connect(other);
    await d.hello(1); // 500 changes after seq 1: exactly one full page
    expect(d.received.at(-1)).toMatchObject({ type: "changes", caughtUp: true });
    expect(d.changes()).toHaveLength(500);
    d.close();
  });

  it("sends a new device a fresh copy instead of the whole history", async () => {
    const s = await signIn();
    await postChanges(s, [ops.createThread(s.deviceId)]);
    const d = await Device.connect(await signIn({ workspaceId: s.workspaceId, userId: s.userId }));
    await d.hello(0);
    expect(d.received[0]).toMatchObject({ type: "reset", reason: "new_device" });
    d.close();
  });

  it("removes deleted text from the change history too", async () => {
    const s = await signIn();
    const d = await Device.connect(s);
    await d.hello();
    const { threadId } = await thread(d, s);
    await d.push(ops.deleteThread(s.deviceId, threadId));
    const log = await runInDurableObject(env.WORKSPACE.getByName(s.workspaceId), (_i, state) =>
      state.storage.sql
        .exec<{ op: string }>("SELECT op FROM ops")
        .toArray()
        .map((r) => r.op)
        .join("\n"),
    );
    expect(log).not.toContain("secret question text");
    d.close();
  });

  it("lets a follow-up that replies to the latest answer continue the thread", async () => {
    const s = await signIn();
    const d = await Device.connect(s);
    await d.hello();
    const { threadId, questionId } = await thread(d, s);
    const run = ops.startRun(s.deviceId, threadId, questionId);
    await d.push(run);
    const answerId = run.type === "run.start" ? run.answerMessageId : "";
    await d.next(
      (m) =>
        m.type === "changes" &&
        m.changes.some((c) => c.op.type === "message.append" && c.op.message.id === answerId),
    );
    const followUp = ops.append(s.deviceId, threadId, answerId, "and then?");
    const followUpId = followUp.type === "message.append" ? followUp.message.id : "";
    const [a, b] = await d.push(followUp, ops.startRun(s.deviceId, threadId, followUpId));
    expect([a?.type, b?.type]).toEqual(["ack", "ack"]);
    d.close();
  });

  it("resumes a stream after the last event the browser saw, whatever the URL says", async () => {
    const s = await signIn();
    const d = await Device.connect(s);
    await d.hello();
    const { threadId, questionId } = await thread(d, s);
    const run = ops.startRun(s.deviceId, threadId, questionId);
    await d.push(run);
    const runId = run.type === "run.start" ? run.runId : "";
    await d.next(
      (m) =>
        m.type === "changes" &&
        m.changes.some((c) => c.op.type === "run.update" && c.op.status === "done"),
    );
    const res = await exports.default.fetch(`${BASE}/v1/runs/${runId}/events?offset=0`, {
      headers: { Authorization: `Bearer ${s.token}`, "Last-Event-ID": "2" },
    });
    const first = (await res.text()).split("\n").find((l) => l.startsWith("id: "));
    expect(first).toBe("id: 3");
    d.close();
  });

  it("closes a socket once its token has expired", async () => {
    const s = await signIn();
    // Token expiry has whole-second precision: pick a time that leaves at least 1.5 s to connect.
    const issuedAt = Date.now();
    const short = await issueToken(
      env.AUTH_SECRET,
      { userId: s.userId, deviceId: s.deviceId, workspaceIds: [s.workspaceId] },
      issuedAt,
      2,
    );
    const expiresAt = (Math.floor(issuedAt / 1000) + 2) * 1000;
    const d = await Device.connect({ ...s, token: short });
    await d.hello();
    await new Promise((r) => setTimeout(r, Math.max(0, expiresAt - Date.now()) + 50));
    d.send({ type: "push", ops: [ops.createThread(s.deviceId)] });
    const m = await d.next((x) => x.type === "error");
    expect(m).toMatchObject({ error: { code: "unauthorized", action: "sign_in" } });
  });

  it("forgets an answer's stream when its thread is deleted", async () => {
    const s = await signIn();
    const d = await Device.connect(s);
    await d.hello();
    const { threadId, questionId } = await thread(d, s);
    const run = ops.startRun(s.deviceId, threadId, questionId);
    await d.push(run);
    const runId = run.type === "run.start" ? run.runId : "";
    await d.next(
      (m) =>
        m.type === "changes" &&
        m.changes.some((c) => c.op.type === "run.update" && c.op.status === "done"),
    );
    await d.push(ops.deleteThread(s.deviceId, threadId));
    await new Promise((r) => setTimeout(r, 100));
    const res = await exports.default.fetch(`${BASE}/v1/runs/${runId}/events`, {
      headers: { Authorization: `Bearer ${s.token}` },
    });
    expect(res.status).toBe(404);
    d.close();
  });

  it("does not hand out development tokens outside development", async () => {
    const config = (await import("../wrangler.jsonc?raw")).default;
    expect(config).toContain('"ENVIRONMENT": "production"');
    expect(config).not.toContain('"ENVIRONMENT": "development"');
  });

  it("never starts an answer whose thread was deleted before it was handed over", async () => {
    const runId = uuidv7();
    const stub = RUN.getByName(runId);
    await stub.purge();
    await stub.start({
      runId,
      workspaceId: uuidv7(),
      modelId: "sim/echo",
      context: [],
      traceparent: "",
    });
    const tables = await runInDurableObject(stub, (_i, state) =>
      state.storage.sql
        .exec("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'run'")
        .toArray(),
    );
    expect(tables).toEqual([]);
  });

  it("marks an answer stopped when its thread is deleted mid-answer", async () => {
    const s = await signIn();
    const d = await Device.connect(s);
    await d.hello();
    const { threadId, questionId } = await thread(d, s);
    const run = ops.startRun(s.deviceId, threadId, questionId, "sim/stall");
    await d.push(run);
    const runId = run.type === "run.start" ? run.runId : "";
    await d.next(
      (m) =>
        m.type === "changes" &&
        m.changes.some((c) => c.op.type === "run.update" && c.op.status === "running"),
    );
    await d.push(ops.deleteThread(s.deviceId, threadId));
    const done = await d.next(
      (m) =>
        m.type === "changes" &&
        m.changes.some(
          (c) => c.op.type === "run.update" && c.op.runId === runId && c.op.status === "stopped",
        ),
    );
    expect(done).toBeTruthy();
    const res = await exports.default.fetch(`${BASE}/v1/runs/${runId}/events`, {
      headers: { Authorization: `Bearer ${s.token}` },
    });
    expect(res.status).toBe(404);
    d.close();
  });

  it("does not answer again after a finished stream has been cleaned up", async () => {
    const s = await signIn();
    const d = await Device.connect(s);
    await d.hello();
    const { threadId, questionId } = await thread(d, s);
    const run = ops.startRun(s.deviceId, threadId, questionId);
    await d.push(run);
    const runId = run.type === "run.start" ? run.runId : "";
    await d.next(
      (m) =>
        m.type === "changes" &&
        m.changes.some((c) => c.op.type === "run.update" && c.op.status === "done"),
    );
    const stub = RUN.getByName(runId);
    await runDurableObjectAlarm(stub); // the hour-later cleanup
    await stub.start({
      runId,
      workspaceId: s.workspaceId,
      modelId: "sim/echo",
      context: [],
      traceparent: "",
    });
    const tables = await runInDurableObject(stub, (_i, state) =>
      state.storage.sql
        .exec("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'run'")
        .toArray(),
    );
    expect(tables).toEqual([]);
    d.close();
  });

  it("schedules housekeeping for a workspace as soon as a device connects", async () => {
    const s = await signIn();
    const d = await Device.connect(s);
    await d.hello();
    const ws = env.WORKSPACE.getByName(s.workspaceId);
    await runInDurableObject(ws, (_i, state) => state.storage.deleteAlarm());
    const again = await Device.connect(s);
    await again.hello();
    const alarm = await runInDurableObject(ws, (_i, state) => state.storage.getAlarm());
    expect(alarm).not.toBeNull();
    d.close();
    again.close();
  });
});

void PROTOCOL_VERSION;
