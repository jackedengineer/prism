// @vitest-environment node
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

const text = (m: { parts: { type: string; text?: string }[] } | undefined) =>
  m?.parts.map((p) => p.text ?? "").join("");

describe("starting and continuing a thread", () => {
  it("shows the first message at once, marked waiting, with an answer on its way", async () => {
    const { ws, actions } = await device();
    const threadId = await actions.startThread("What is a tariff model?");
    const view = await threadView(ws.store, threadId);
    expect(view?.path.map((m) => [m.role, text(m), m.waiting])).toEqual([
      ["user", "What is a tariff model?", true],
    ]);
    expect(view?.answers.get(view.path[0]?.id ?? "")?.status).toBe("queued");
  });

  it("marks an answer as reachable only once the server has its request", async () => {
    const { ws, actions, settle } = await device();
    const threadId = await actions.startThread("Hello");
    const before = await threadView(ws.store, threadId);
    expect([...(before?.answers.values() ?? [])].map((a) => a.sent)).toEqual([false]);
    await settle();
    const after = await threadView(ws.store, threadId);
    expect([...(after?.answers.values() ?? [])].map((a) => a.sent)).toEqual([true]);
  });

  it("adds the saved answer to the path, and a follow-up replies to that answer", async () => {
    const { ws, actions, net, settle, rejections } = await device();
    const threadId = await actions.startThread("First");
    await settle();
    const runId = net.startedRuns[0] ?? "";
    net.completeRun(runId, { status: "done", parts: [{ type: "text", text: "Answer one" }] });
    await settle();
    const view = await threadView(ws.store, threadId);
    expect(view?.path.map(text)).toEqual(["First", "Answer one"]);
    if (!view) throw new Error("no view");
    await actions.reply(view, "Second");
    await settle();
    expect(rejections).toEqual([]);
    const after = await threadView(ws.store, threadId);
    expect(after?.path.map(text)).toEqual(["First", "Answer one", "Second"]);
    expect(net.snapshot().runs).toHaveLength(2);
  });

  it("shows a newer answer after retrying a failed one", async () => {
    const { ws, actions, net, settle } = await device();
    const threadId = await actions.startThread("Try");
    await settle();
    net.completeRun(net.startedRuns[0] ?? "", { status: "failed", parts: [] });
    await settle();
    const failed = await threadView(ws.store, threadId);
    const promptId = failed?.path[0]?.id ?? "";
    expect(failed?.answers.get(promptId)?.status).toBe("failed");
    await actions.retry(threadId, promptId);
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
});

describe("thread list", () => {
  it("names a thread after its first message and shows each state in turn", async () => {
    const { ws, actions, net, settle, deviceId } = await device();
    const threadId = await actions.startThread("Usage-based vs seat pricing");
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
    const threadId = await actions.startThread("x");
    await actions.saveDraft(threadId, "half a thought");
    expect((await threadList(ws.store, deviceId))[0]?.hasDraft).toBe(true);
  });
});
