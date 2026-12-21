import { runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import type { Change, ClientOp, Message, RunEvent, ServerMessage } from "@prism/protocol";
import { uuidv7 } from "uuidv7";
import { describe, expect, it } from "vitest";
import { BASE, Device, ops, type Session, signIn } from "./helpers";

/** A device with a thread holding one question, ready to ask for an answer. */
async function setup() {
  const s = await signIn();
  const d = await Device.connect(s);
  await d.hello();
  const threadId = uuidv7();
  const question = ops.append(s.deviceId, threadId, null, "What is a prism?");
  await d.push(ops.createThread(s.deviceId, threadId), question);
  const questionId = question.type === "message.append" ? question.message.id : "";
  return { s, d, threadId, questionId };
}

const runId = (op: ClientOp) => (op.type === "run.start" ? op.runId : "");

function finished(id: string) {
  return (m: ServerMessage) =>
    m.type === "changes" &&
    m.changes.some(
      (c) =>
        c.op.type === "run.update" &&
        c.op.runId === id &&
        !["queued", "running"].includes(c.op.status),
    );
}

function runUpdates(d: Device, id: string) {
  return d
    .changes()
    .filter(
      (c): c is Change & { op: { type: "run.update" } } =>
        c.op.type === "run.update" && c.op.runId === id,
    )
    .map((c) => c.op.status);
}

function savedAnswer(d: Device, id: string): Message {
  const found = d
    .changes()
    .find(
      (c) => c.op.type === "message.append" && "runId" in c.op.message && c.op.message.runId === id,
    );
  if (found?.op.type !== "message.append") throw new Error(`no saved answer for ${id}`);
  return found.op.message;
}

function textOf(m: Message): string {
  return m.parts.map((p) => (p.type === "text" ? p.text : "")).join("");
}

async function readEvents(s: Session, id: string, offset = 0): Promise<RunEvent[]> {
  const res = await exports.default.fetch(`${BASE}/v1/runs/${id}/events?offset=${offset}`, {
    headers: { Authorization: `Bearer ${s.token}` },
  });
  expect(res.headers.get("Content-Type")).toContain("text/event-stream");
  const text = await res.text();
  return text
    .split("\n")
    .filter((l) => l.startsWith("data: "))
    .map((l) => JSON.parse(l.slice(6)) as RunEvent);
}

describe("answers", () => {
  it("streams a simulated answer and saves it without moving the thread's open end", async () => {
    const { s, d, threadId, questionId } = await setup();
    const start = ops.startRun(s.deviceId, threadId, questionId);
    const [ack] = await d.push(start);
    expect(ack?.type).toBe("ack");
    await d.next(finished(runId(start)));

    expect(runUpdates(d, runId(start))).toEqual(["running", "done"]);
    const answer = d
      .changes()
      .find((c) => c.op.type === "message.append" && c.op.message.role === "assistant");
    expect(answer?.op.type === "message.append" && answer.op.message).toMatchObject({
      parentId: questionId,
      runId: runId(start),
    });
    const head = await runInDurableObject(
      env.WORKSPACE.getByName(s.workspaceId),
      (_i, state) =>
        state.storage.sql.exec<{ h: string }>("SELECT head_message_id AS h FROM threads").one().h,
    );
    expect(head).toBe(questionId);

    const events = await readEvents(s, runId(start));
    expect(events.map((e) => e.offset)).toEqual(events.map((_, i) => i));
    expect(events.at(-1)).toMatchObject({ type: "done", status: "done" });
    const text = events.flatMap((e) => (e.type === "text" ? [e.text] : [])).join("");
    expect(text).toContain("What is a prism?");
    d.close();
  });

  it("resumes the stream from an offset", async () => {
    const { s, d, threadId, questionId } = await setup();
    const start = ops.startRun(s.deviceId, threadId, questionId);
    await d.push(start);
    await d.next(finished(runId(start)));
    const all = await readEvents(s, runId(start));
    const rest = await readEvents(s, runId(start), 2);
    expect(rest).toEqual(all.slice(2));
    d.close();
  });

  it("starts one answer when the same run is asked for twice", async () => {
    const { s, d, threadId, questionId } = await setup();
    const start = ops.startRun(s.deviceId, threadId, questionId);
    const again = { ...start, opId: uuidv7() };
    const [a, b] = await d.push(start, again);
    expect(a?.type === "ack" && b?.type === "ack" && a.seq === b.seq).toBe(true);
    await d.next(finished(runId(start)));
    const count = await runInDurableObject(
      env.WORKSPACE.getByName(s.workspaceId),
      (_i, state) =>
        state.storage.sql
          .exec<{ n: number }>("SELECT COUNT(*) AS n FROM messages WHERE role = 'assistant'")
          .one().n,
    );
    expect(count).toBe(1);
    d.close();
  });

  it("marks an answer failed, and saves nothing, when the provider fails before any text", async () => {
    const { s, d, threadId, questionId } = await setup();
    const start = ops.startRun(s.deviceId, threadId, questionId, "sim/fail-early");
    await d.push(start);
    await d.next(finished(runId(start)));
    expect(runUpdates(d, runId(start)).at(-1)).toBe("failed");
    expect(
      d.changes().some((c) => c.op.type === "message.append" && c.op.message.role === "assistant"),
    ).toBe(false);
    d.close();
  });

  it("keeps the partial text when the provider stops midway", async () => {
    const { s, d, threadId, questionId } = await setup();
    const start = ops.startRun(s.deviceId, threadId, questionId, "sim/cutoff");
    await d.push(start);
    await d.next(finished(runId(start)));
    expect(runUpdates(d, runId(start)).at(-1)).toBe("interrupted");
    const saved = d
      .changes()
      .find((c) => c.op.type === "message.append" && c.op.message.role === "assistant");
    expect(saved).toBeDefined();
    d.close();
  });

  it("stops an answer that goes silent", async () => {
    const { s, d, threadId, questionId } = await setup();
    const start = ops.startRun(s.deviceId, threadId, questionId, "sim/stall");
    await d.push(start);
    await d.next(finished(runId(start)));
    expect(runUpdates(d, runId(start)).at(-1)).toBe("interrupted");
    d.close();
  });

  it("stops an answer when asked, from any device", async () => {
    const { s, d, threadId, questionId } = await setup();
    const laptop = await Device.connect(
      await signIn({ workspaceId: s.workspaceId, userId: s.userId }),
    );
    await laptop.hello();
    const start = ops.startRun(s.deviceId, threadId, questionId, "sim/stall");
    await d.push(start);
    await d.next(
      (m) =>
        m.type === "changes" &&
        m.changes.some((c) => c.op.type === "run.update" && c.op.status === "running"),
    );
    await laptop.push(ops.stopRun(laptop.session.deviceId, runId(start)));
    await d.next(finished(runId(start)));
    expect(runUpdates(d, runId(start)).at(-1)).toBe("stopped");
    d.close();
    laptop.close();
  });

  it("records an estimated cost for what arrived before a stop", async () => {
    const { s, d, threadId, questionId } = await setup();
    const start = ops.startRun(s.deviceId, threadId, questionId, "sim/stall");
    await d.push(start);
    // The stalling model writes a few words, then goes quiet: stop it then.
    await new Promise((r) => setTimeout(r, 50)); // words come at once here; silence ends at 200 ms
    await d.push(ops.stopRun(s.deviceId, runId(start)));
    await d.next(finished(runId(start)));
    const last = d
      .changes()
      .filter((c) => c.op.type === "run.update" && c.op.runId === runId(start))
      .at(-1)?.op;
    expect(last?.type === "run.update" && last.status).toBe("stopped");
    const usage = last?.type === "run.update" ? last.usage : undefined;
    expect(usage?.estimated).toBe(true);
    expect(usage?.outputTokens).toBeGreaterThan(0);
    expect(usage?.costMicros).toBeGreaterThan(0);
    d.close();
  });

  it("records no cost when an answer is stopped before any word arrived", async () => {
    const { s, d, threadId, questionId } = await setup();
    const start = ops.startRun(s.deviceId, threadId, questionId, "sim/fail-early");
    await d.push(start);
    await d.next(finished(runId(start)));
    const last = d
      .changes()
      .filter((c) => c.op.type === "run.update" && c.op.runId === runId(start))
      .at(-1)?.op;
    expect(last?.type === "run.update" && last.usage).toBeUndefined();
    d.close();
  });

  it("continues an answer that stopped early from where it ended, charging only the new words", async () => {
    const { s, d, threadId, questionId } = await setup();
    const first = ops.startRun(s.deviceId, threadId, questionId, "sim/cutoff");
    await d.push(first);
    await d.next(finished(runId(first)));
    const partial = savedAnswer(d, runId(first));
    const partialText = textOf(partial);
    expect(partialText.length).toBeGreaterThan(0);

    const next = {
      ...ops.startRun(s.deviceId, threadId, questionId, "sim/cutoff"),
      continueMessageId: partial.id,
    };
    const [ack] = await d.push(next);
    expect(ack?.type).toBe("ack");
    await d.next(finished(runId(next)));

    const whole = savedAnswer(d, runId(next));
    expect(whole.parentId).toBe(questionId);
    expect(textOf(whole).startsWith(partialText)).toBe(true);
    expect(textOf(whole).length).toBeGreaterThan(partialText.length);
    expect(textOf(whole)).toMatch(/so far\.$/);
    // The stream starts with what was already there, so a screen can show it at once.
    const events = await readEvents(s, runId(next));
    const firstText = events.find((e) => e.type === "text");
    expect(firstText?.type === "text" && firstText.text).toBe(partialText);
    const last = d
      .changes()
      .filter((c) => c.op.type === "run.update" && c.op.runId === runId(next))
      .at(-1)?.op;
    expect(last?.type === "run.update" && last.status).toBe("done");
    const usage = last?.type === "run.update" ? last.usage : undefined;
    const newWords = textOf(whole).length - partialText.length;
    expect(usage?.outputTokens).toBe(Math.ceil(newWords / 4));
    d.close();
  });

  it("refuses to continue from a message that isn't an answer to the same question", async () => {
    const { s, d, threadId, questionId } = await setup();
    const bad = {
      ...ops.startRun(s.deviceId, threadId, questionId),
      continueMessageId: questionId,
    };
    const [reply] = await d.push(bad);
    expect(reply?.type).toBe("reject");
    d.close();
  });

  it("never calls the provider twice after a restart; the answer is marked interrupted", async () => {
    const { s, d, threadId, questionId } = await setup();
    const start = ops.startRun(s.deviceId, threadId, questionId);
    await d.push(start);
    await d.next(finished(runId(start)));
    // Simulate a crash after the call: a fresh run left in "running" with the call recorded.
    const id = uuidv7();
    const stub = env.RUN.getByName(id);
    await runInDurableObject(stub, async (instance, state) => {
      const run = instance as unknown as { start: (a: unknown) => Promise<void> };
      await run.start({
        runId: id,
        workspaceId: s.workspaceId,
        modelId: "sim/echo",
        context: [],
        traceparent: "",
      });
      state.storage.sql.exec("UPDATE run SET provider_called = 1, status = 'running'");
    });
    await runDurableObjectAlarm(stub);
    const status = await runInDurableObject(
      stub,
      (_i, state) =>
        state.storage.sql.exec<{ status: string }>("SELECT status FROM run").one().status,
    );
    expect(status).toBe("interrupted");
    d.close();
  });

  it("hides an answer's stream from other workspaces", async () => {
    const { s, d, threadId, questionId } = await setup();
    const start = ops.startRun(s.deviceId, threadId, questionId);
    await d.push(start);
    await d.next(finished(runId(start)));
    const stranger = await signIn();
    const res = await exports.default.fetch(`${BASE}/v1/runs/${runId(start)}/events`, {
      headers: { Authorization: `Bearer ${stranger.token}` },
    });
    expect(res.status).toBe(404);
    d.close();
  });

  it("refuses an unknown model", async () => {
    const { s, d, threadId, questionId } = await setup();
    const [r] = await d.push(ops.startRun(s.deviceId, threadId, questionId, "sim/nope"));
    expect(r).toMatchObject({ type: "reject", error: { code: "bad_request" } });
    d.close();
  });
});
