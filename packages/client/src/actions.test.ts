// @vitest-environment node
import { SIMULATED_MODEL } from "@prism/models";
import { createLogger, memorySink } from "@prism/observability";
import { SyncClient } from "@prism/sync";
import { nodeDb } from "@prism/sync/testing";
import { ManualTimers, SimNetwork } from "@prism/testing";
import { uuidv7 } from "uuidv7";
import { afterEach, describe, expect, it } from "vitest";
import { Actions } from "./actions";
import { threadList, threadView } from "./queries";
import { Workspace } from "./workspace";

const log = createLogger({ service: "web-test", sink: memorySink(), level: "error" });
const opened: Workspace[] = [];
afterEach(() => {
  for (const w of opened.splice(0)) w.close();
});

async function device() {
  const net = new SimNetwork();
  const deviceId = uuidv7();
  const timers = new ManualTimers();
  const ws = await Workspace.open({
    db: nodeDb(),
    roles: {
      onRole: (fn) => {
        fn({ role: "leader" });
        return () => {};
      },
    },
    bus: new BroadcastChannel(`t-${uuidv7()}`),
    log,
    makeClient: (store) =>
      new SyncClient({
        store,
        transport: net.transport(deviceId),
        fetchSnapshot: async () => net.snapshot(),
        setTimer: timers.set,
        clearTimer: timers.clear,
      }),
  });
  opened.push(ws);
  const settle = async () => {
    for (let i = 0; i < 50; i++) {
      await new Promise((r) => setTimeout(r, 2));
      if (net.toClient(deviceId) + net.toServer(deviceId) === 0 && net.queued(deviceId) === 0)
        return;
    }
    throw new Error("did not settle");
  };
  const rejections: string[] = [];
  ws.onRejected((r) => rejections.push(r.error.code));
  return { net, ws, settle, actions: new Actions(ws, deviceId), deviceId, rejections };
}

const draftText = (ws: Workspace, deviceId: string, key: string) =>
  ws.store.read(async (tx) => {
    const rows = await tx.all<{ text: string }>(
      "SELECT text FROM drafts WHERE thread_key = ? AND device_id = ?",
      [key, deviceId],
    );
    return rows[0]?.text ?? null;
  });

const text = (m: { parts: { type: string; text?: string }[] } | undefined) =>
  m?.parts.map((p) => p.text ?? "").join("");

describe("withdrawing a message that is still waiting to send", () => {
  it("records when each waiting message was written", async () => {
    const { ws, actions } = await device();
    const before = Date.now();
    const threadId = await actions.startThread("Later", SIMULATED_MODEL);
    const view = await threadView(ws.store, threadId);
    expect(view?.path[0]?.waitingSince).toBeGreaterThanOrEqual(before);
  });

  it("removes a waiting first message with its thread, so nothing is ever sent", async () => {
    const { ws, actions, net, settle, deviceId } = await device();
    const threadId = await actions.startThread("Never mind", SIMULATED_MODEL);
    const first = (await threadView(ws.store, threadId))?.path[0];
    if (!first) throw new Error("no message");
    expect(first.withdrawable).toBe(true);
    expect(await actions.withdraw(threadId, first.id)).toEqual({ threadGone: true });
    expect(await threadView(ws.store, threadId)).toBeNull();
    expect(await draftText(ws, deviceId, "new")).toBe("Never mind");
    expect(await threadList(ws.store, "any")).toEqual([]);
    await settle();
    expect(net.snapshot().threads).toEqual([]);
    expect(net.startedRuns).toEqual([]);
  });

  it("removes only a waiting reply, keeping the thread and its saved messages", async () => {
    const { ws, actions, net, settle, deviceId } = await device();
    const threadId = await actions.startThread("First", SIMULATED_MODEL);
    await settle();
    net.cut(deviceId);
    const view = await threadView(ws.store, threadId);
    if (!view) throw new Error("no view");
    await actions.reply(view, "Second", SIMULATED_MODEL);
    const reply = (await threadView(ws.store, threadId))?.path.at(-1);
    if (!reply?.waiting) throw new Error("reply should be waiting");
    await actions.withdraw(threadId, reply.id);
    const after = await threadView(ws.store, threadId);
    expect(after?.path.map(text)).toEqual(["First"]);
    expect(await draftText(ws, deviceId, threadId)).toBe("Second");
    const left = (await ws.store.pending()).map((op) => op.type);
    expect(left.filter((t) => t === "message.append" || t === "run.start")).toEqual([]);
  });

  it("also withdraws a waiting message written after it in the same thread", async () => {
    const { ws, actions, net, settle, deviceId } = await device();
    const threadId = await actions.startThread("First", SIMULATED_MODEL);
    await settle();
    net.cut(deviceId);
    const v1 = await threadView(ws.store, threadId);
    if (!v1) throw new Error("no view");
    await actions.reply(v1, "Second", SIMULATED_MODEL);
    const v2 = await threadView(ws.store, threadId);
    if (!v2) throw new Error("no view");
    await actions.reply(v2, "Third", SIMULATED_MODEL);
    const second = v2.path.at(-1);
    if (!second) throw new Error("no reply");
    await actions.withdraw(threadId, second.id);
    expect((await threadView(ws.store, threadId))?.path.map(text)).toEqual(["First"]);
    // Nothing left that the server would refuse for pointing at a withdrawn message.
    const left = (await ws.store.pending()).map((op) => op.type);
    expect(left.filter((t) => t === "message.append" || t === "run.start")).toEqual([]);
  });

  it("refuses to withdraw a message that went out on a connection that then dropped", async () => {
    const { ws, actions, net, settle, deviceId } = await device();
    await settle(); // connected
    const threadId = await actions.startThread("Maybe sent", SIMULATED_MODEL);
    await new Promise((r) => setTimeout(r, 10)); // the client puts it on the wire
    net.cut(deviceId); // and the connection dies before anyone knows if it arrived
    const view = await threadView(ws.store, threadId);
    const first = view?.path[0];
    if (!first) throw new Error("no message");
    expect(first.waiting).toBe(true);
    expect(first.withdrawable).toBe(false);
    await expect(actions.withdraw(threadId, first.id)).rejects.toThrow(/already sent/);
  });

  it("refuses to withdraw a message the server already has", async () => {
    const { ws, actions, settle } = await device();
    const threadId = await actions.startThread("Sent", SIMULATED_MODEL);
    await settle();
    const first = (await threadView(ws.store, threadId))?.path[0];
    if (!first) throw new Error("no message");
    await expect(actions.withdraw(threadId, first.id)).rejects.toThrow(/already sent/);
    expect((await threadView(ws.store, threadId))?.path.map(text)).toEqual(["Sent"]);
  });
});

describe("starting and continuing a thread", () => {
  it("shows the first message at once, marked waiting, with an answer on its way", async () => {
    const { ws, actions } = await device();
    const threadId = await actions.startThread("What is a tariff model?", SIMULATED_MODEL);
    const view = await threadView(ws.store, threadId);
    expect(view?.path.map((m) => [m.role, text(m), m.waiting])).toEqual([
      ["user", "What is a tariff model?", true],
    ]);
    expect(view?.answers.get(view.path[0]?.id ?? "")?.status).toBe("queued");
  });

  it("marks an answer as reachable only once the server has its request", async () => {
    const { ws, actions, settle } = await device();
    const threadId = await actions.startThread("Hello", SIMULATED_MODEL);
    const before = await threadView(ws.store, threadId);
    expect([...(before?.answers.values() ?? [])].map((a) => a.sent)).toEqual([false]);
    await settle();
    const after = await threadView(ws.store, threadId);
    expect([...(after?.answers.values() ?? [])].map((a) => a.sent)).toEqual([true]);
  });

  it("adds the saved answer to the path, and a follow-up replies to that answer", async () => {
    const { ws, actions, net, settle, rejections } = await device();
    const threadId = await actions.startThread("First", SIMULATED_MODEL);
    await settle();
    const runId = net.startedRuns[0] ?? "";
    net.completeRun(runId, { status: "done", parts: [{ type: "text", text: "Answer one" }] });
    await settle();
    const view = await threadView(ws.store, threadId);
    expect(view?.path.map(text)).toEqual(["First", "Answer one"]);
    if (!view) throw new Error("no view");
    await actions.reply(view, "Second", SIMULATED_MODEL);
    await settle();
    expect(rejections).toEqual([]);
    const after = await threadView(ws.store, threadId);
    expect(after?.path.map(text)).toEqual(["First", "Answer one", "Second"]);
    expect(net.snapshot().runs).toHaveLength(2);
  });

  it("shows a newer answer after retrying a failed one", async () => {
    const { ws, actions, net, settle } = await device();
    const threadId = await actions.startThread("Try", SIMULATED_MODEL);
    await settle();
    net.completeRun(net.startedRuns[0] ?? "", { status: "failed", parts: [] });
    await settle();
    const failed = await threadView(ws.store, threadId);
    const promptId = failed?.path[0]?.id ?? "";
    expect(failed?.answers.get(promptId)?.status).toBe("failed");
    await actions.retry(threadId, promptId, SIMULATED_MODEL);
    await settle();
    net.completeRun(net.startedRuns[1] ?? "", {
      status: "done",
      parts: [{ type: "text", text: "ok" }],
    });
    await settle();
    const view = await threadView(ws.store, threadId);
    expect(view?.answers.get(promptId)?.status).toBe("done");
    expect(view?.path.map(text)).toEqual(["Try", "ok"]);
  });

  it("continues an answer that stopped early from the earlier answer", async () => {
    const { ws, actions, net, settle } = await device();
    const threadId = await actions.startThread("Go on", SIMULATED_MODEL);
    await settle();
    const firstRun = net.startedRuns[0] ?? "";
    net.completeRun(firstRun, { status: "interrupted", parts: [{ type: "text", text: "Half" }] });
    await settle();
    const cut = await threadView(ws.store, threadId);
    const promptId = cut?.path[0]?.id ?? "";
    const partial = cut?.answers.get(promptId);
    expect(partial?.status).toBe("interrupted");
    if (!partial) throw new Error("no answer");
    await actions.continueAnswer(threadId, partial);
    await settle();
    const nextRun = net.startedRuns[1] ?? "";
    expect(net.store.findRun(nextRun)).toMatchObject({
      promptMessageId: promptId,
      continueMessageId: partial.answerMessageId,
      modelId: partial.modelId,
    });
    net.completeRun(nextRun, { status: "done", parts: [{ type: "text", text: "Half and whole" }] });
    await settle();
    const view = await threadView(ws.store, threadId);
    expect(view?.path.map(text)).toEqual(["Go on", "Half and whole"]);
  });
});

describe("thread list", () => {
  it("names a thread after its first message and shows each state in turn", async () => {
    const { ws, actions, net, settle, deviceId } = await device();
    const threadId = await actions.startThread("Usage-based vs seat pricing", SIMULATED_MODEL);
    const list = async () => (await threadList(ws.store, deviceId)).find((t) => t.id === threadId);
    expect(await list()).toMatchObject({ title: "Usage-based vs seat pricing", state: "waiting" });
    await settle();
    expect((await list())?.state).toBe("answering");
    net.completeRun(net.startedRuns[0] ?? "", {
      status: "done",
      parts: [{ type: "text", text: "a" }],
    });
    await settle();
    expect((await list())?.state).toBe("unread");
    await actions.markRead(threadId);
    await settle();
    expect((await list())?.state).toBe("idle");
  });

  it("shows a draft on its thread", async () => {
    const { ws, actions, deviceId } = await device();
    const threadId = await actions.startThread("x", SIMULATED_MODEL);
    await actions.saveDraft(threadId, "half a thought");
    expect((await threadList(ws.store, deviceId))[0]?.hasDraft).toBe(true);
  });
});

describe("what this tab just sent", () => {
  it("is at hand for the thread to show before its read, with the answer it asked for", async () => {
    const { actions } = await device();
    const threadId = await actions.startThread("Show me at once", SIMULATED_MODEL);
    const [first] = actions.sent.of(threadId);
    expect(first?.text).toBe("Show me at once");
    expect(first?.runId).toBeDefined();
    expect(actions.sent.of("another-thread")).toEqual([]);
  });

  it("includes replies, in order", async () => {
    const { actions, ws } = await device();
    const threadId = await actions.startThread("First", SIMULATED_MODEL);
    const view = await threadView(ws.store, threadId);
    if (!view) throw new Error("no thread");
    await actions.reply(view, "Second", SIMULATED_MODEL);
    expect(actions.sent.of(threadId).map((m) => m.text)).toEqual(["First", "Second"]);
  });

  it("can stop the answer before the thread has been read", async () => {
    const { actions, ws } = await device();
    const threadId = await actions.startThread("Stop me early", SIMULATED_MODEL);
    await actions.stop(actions.sent.of(threadId)[0]?.runId as string);
    const stops = (await ws.store.pending()).filter((op) => op.type === "run.stop");
    expect(stops).toHaveLength(1);
  });
});
