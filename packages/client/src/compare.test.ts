// @vitest-environment node
import { modelInfo } from "@prism/models";
import { createLogger, memorySink } from "@prism/observability";
import { SyncClient } from "@prism/sync";
import { nodeDb } from "@prism/sync/testing";
import { ManualTimers, SimNetwork } from "@prism/testing";
import { uuidv7 } from "uuidv7";
import { afterEach, describe, expect, it } from "vitest";
import { Actions } from "./actions";
import { answerOptions } from "./answer-options";
import { chipLabel, comparingLabel, modelsToAsk, toggleCompared } from "./compare";
import { openEnd, turns } from "./open-end";
import { threadList, threadView } from "./queries";
import { Workspace } from "./workspace";

const A = "sim/echo";
const B = "sim/cutoff";
const C = "sim/stall";

const log = createLogger({ service: "web-test", sink: memorySink(), level: "error" });
const opened: Workspace[] = [];
afterEach(() => {
  for (const w of opened.splice(0)) w.close();
});

async function device(net = new SimNetwork()) {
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
  const actions = new Actions(ws, deviceId);
  const view = async (threadId: string) => {
    const v = await threadView(ws.store, threadId);
    if (!v) throw new Error("no thread");
    return v;
  };
  /** The server's run for a model's answer to a question. */
  const runOf = (promptId: string, modelId: string) => {
    const id = net.startedRuns.findLast((r) => {
      const run = net.store.findRun(r);
      return run?.promptMessageId === promptId && run.modelId === modelId;
    });
    if (!id) throw new Error(`no run for ${modelId}`);
    return id;
  };
  const answer = (promptId: string, modelId: string, text: string) =>
    net.completeRun(runOf(promptId, modelId), { status: "done", parts: [{ type: "text", text }] });
  return { net, ws, settle, actions, deviceId, rejections, view, runOf, answer };
}

const text = (m: { parts: { type: string; text?: string }[] } | undefined) =>
  m?.parts.map((p) => p.text ?? "").join("");
const models = (list: readonly { modelId: string }[] | undefined) => list?.map((a) => a.modelId);

describe("asking several models at once", () => {
  it("asks each model the same question and shows the answers beside each other", async () => {
    const { actions, settle, net, view, rejections } = await device();
    const threadId = await actions.startThread("Which is faster?", [A, B, C]);
    await settle();
    expect(rejections).toEqual([]);
    expect(net.startedRuns).toHaveLength(3);
    const v = await view(threadId);
    const prompt = v.path[0]?.id ?? "";
    expect(models(v.compared.get(prompt))).toEqual([A, B, C]);
    expect(v.compared.get(prompt)?.map((a) => a.status)).toEqual(["queued", "queued", "queued"]);
  });

  it("gives each answer its own saved text", async () => {
    const { actions, settle, view, answer } = await device();
    const threadId = await actions.startThread("Q", [A, B]);
    await settle();
    const prompt = (await view(threadId)).path[0]?.id ?? "";
    answer(prompt, B, "from B");
    await settle();
    const half = (await view(threadId)).compared.get(prompt);
    expect(half?.map((a) => [a.modelId, a.status, a.saved && text({ parts: a.saved })])).toEqual([
      [A, "queued", null],
      [B, "done", "from B"],
    ]);
  });

  it("leads with the first model until an answer is replied to", async () => {
    const { actions, settle, view, answer } = await device();
    const threadId = await actions.startThread("Q", [A, B]);
    await settle();
    const prompt = (await view(threadId)).path[0]?.id ?? "";
    answer(prompt, B, "from B");
    answer(prompt, A, "from A");
    await settle();
    const v = await view(threadId);
    expect(v.answers.get(prompt)?.modelId).toBe(A);
    expect(v.path.map(text)).toEqual(["Q", "from A"]);
  });

  it("leads with an answer that has something to show when the first failed", async () => {
    const { actions, settle, view, net, runOf, answer } = await device();
    const threadId = await actions.startThread("Q", [A, B]);
    await settle();
    const prompt = (await view(threadId)).path[0]?.id ?? "";
    net.completeRun(runOf(prompt, A), { status: "failed", parts: [] });
    answer(prompt, B, "from B");
    await settle();
    const v = await view(threadId);
    expect(v.answers.get(prompt)?.modelId).toBe(B);
    expect(v.path.map(text)).toEqual(["Q", "from B"]);
  });

  it("continues the thread through the answer that was replied to, and keeps the others", async () => {
    const { actions, settle, view, answer, rejections, net } = await device();
    const threadId = await actions.startThread("Q", [A, B]);
    await settle();
    const prompt = (await view(threadId)).path[0]?.id ?? "";
    answer(prompt, A, "from A");
    answer(prompt, B, "from B");
    await settle();
    const before = await view(threadId);
    const b = before.compared.get(prompt)?.find((a) => a.modelId === B);
    await actions.reply(before, "And then?", A, b?.answerMessageId);
    await settle();
    expect(rejections).toEqual([]);
    const after = await view(threadId);
    expect(after.path.map(text)).toEqual(["Q", "from B", "And then?"]);
    expect(after.answers.get(prompt)?.modelId).toBe(B);
    expect(models(after.compared.get(prompt))).toEqual([A, B]);
    expect(net.snapshot().threads[0]?.head_message_id).toBe(after.path[2]?.id);
    const [first] = turns(after);
    expect(first?.kind === "turn" && [first.answer?.modelId, first.isLatest]).toEqual([B, false]);
    expect(first?.kind === "turn" && models(first.compared ?? [])).toEqual([A, B]);
  });

  it("replies to the leading answer when none is named", async () => {
    const { actions, settle, view, answer } = await device();
    const threadId = await actions.startThread("Q", [A, B]);
    await settle();
    const prompt = (await view(threadId)).path[0]?.id ?? "";
    answer(prompt, A, "from A");
    answer(prompt, B, "from B");
    await settle();
    await actions.reply(await view(threadId), "Next", [A, B]);
    await settle();
    const v = await view(threadId);
    expect(v.path.map(text)).toEqual(["Q", "from A", "Next"]);
    expect(models(v.compared.get(v.path[2]?.id ?? ""))).toEqual([A, B]);
  });

  it("shows the same comparison on a device that reads it from a full copy", async () => {
    const first = await device();
    const threadId = await first.actions.startThread("Q", [A, B]);
    await first.settle();
    const prompt = (await first.view(threadId)).path[0]?.id ?? "";
    first.answer(prompt, A, "from A");
    await first.settle();
    const second = await device(first.net);
    await second.settle();
    const v = await second.view(threadId);
    expect(v.compared.get(prompt)?.map((a) => [a.modelId, a.status])).toEqual([
      [A, "done"],
      [B, "queued"],
    ]);
  });
});

describe("a second opinion", () => {
  it("puts another model's answer beside the one already there", async () => {
    const { actions, settle, view, answer, net, rejections } = await device();
    const threadId = await actions.startThread("Q", A);
    await settle();
    const prompt = (await view(threadId)).path[0]?.id ?? "";
    answer(prompt, A, "from A");
    await settle();
    expect((await view(threadId)).compared.size).toBe(0);
    await actions.askBeside(threadId, prompt, B);
    await settle();
    expect(rejections).toEqual([]);
    expect(net.startedRuns).toHaveLength(2);
    const v = await view(threadId);
    expect(v.compared.get(prompt)?.map((a) => [a.modelId, a.status])).toEqual([
      [A, "done"],
      [B, "queued"],
    ]);
    expect(v.path.map(text)).toEqual(["Q", "from A"]);
  });

  it("replaces only one model's answer when it is tried again inside a comparison", async () => {
    const { actions, settle, view, net, runOf, answer } = await device();
    const threadId = await actions.startThread("Q", [A, B]);
    await settle();
    const prompt = (await view(threadId)).path[0]?.id ?? "";
    answer(prompt, A, "from A");
    const failed = runOf(prompt, B);
    net.completeRun(failed, { status: "failed", parts: [] });
    await settle();
    await actions.retry(threadId, prompt, B, true);
    await settle();
    const v = await view(threadId);
    const slots = v.compared.get(prompt);
    expect(slots?.map((a) => [a.modelId, a.status])).toEqual([
      [A, "done"],
      [B, "queued"],
    ]);
    expect(slots?.[1]?.runId).not.toBe(failed);
  });

  it("keeps a model's earlier answer when a later try at it wrote nothing", async () => {
    const { actions, settle, view, net, runOf, answer } = await device();
    const threadId = await actions.startThread("Q", [A, B]);
    await settle();
    const prompt = (await view(threadId)).path[0]?.id ?? "";
    answer(prompt, A, "from A");
    answer(prompt, B, "from B");
    await settle();
    await actions.retry(threadId, prompt, B, true);
    await settle();
    net.completeRun(runOf(prompt, B), { status: "failed", parts: [] });
    await settle();
    const b = (await view(threadId)).compared.get(prompt)?.[1];
    expect([b?.status, b?.lastTry?.status, b?.saved && text({ parts: b.saved })]).toEqual([
      "done",
      "failed",
      "from B",
    ]);
  });

  it("goes back to one answer when the question is asked again without beside", async () => {
    const { actions, settle, view } = await device();
    const threadId = await actions.startThread("Q", [A, B]);
    await settle();
    const prompt = (await view(threadId)).path[0]?.id ?? "";
    await actions.retry(threadId, prompt, C);
    await settle();
    const v = await view(threadId);
    expect(v.compared.size).toBe(0);
    expect(v.answers.get(prompt)?.modelId).toBe(C);
  });
});

describe("the open end of a comparison", () => {
  it("is answering until every answer has ended, and Stop stops the ones still going", async () => {
    const { actions, settle, view, answer, runOf, net } = await device();
    const threadId = await actions.startThread("Q", [A, B, C]);
    await settle();
    const prompt = (await view(threadId)).path[0]?.id ?? "";
    answer(prompt, A, "from A");
    await settle();
    const end = openEnd(await view(threadId), []);
    expect(end.answering).toBe(true);
    expect([...end.stopRunIds].sort()).toEqual([runOf(prompt, B), runOf(prompt, C)].sort());
    await actions.stop(...end.stopRunIds);
    await settle();
    expect([...net.stoppedRuns].sort()).toEqual([...end.stopRunIds].sort());
    for (const id of net.stoppedRuns) net.completeRun(id, { status: "stopped", parts: [] });
    await settle();
    const after = await view(threadId);
    expect(openEnd(after, []).answering).toBe(false);
    expect(after.compared.get(prompt)?.map((a) => a.status)).toEqual([
      "done",
      "stopped",
      "stopped",
    ]);
  });

  it("can stop every answer before the thread has been read", async () => {
    const { actions } = await device();
    const threadId = await actions.startThread("Q", [A, B]);
    const sent = actions.sent.of(threadId);
    expect(sent[0]?.runIds).toHaveLength(2);
    expect(openEnd(undefined, sent).stopRunIds).toEqual(sent[0]?.runIds);
  });

  it("says a thread is answering in the list while any answer is being written", async () => {
    const { actions, settle, view, ws, deviceId, net, runOf, answer } = await device();
    const threadId = await actions.startThread("Q", [A, B]);
    await settle();
    const prompt = (await view(threadId)).path[0]?.id ?? "";
    net.completeRun(runOf(prompt, B), { status: "failed", parts: [] });
    await settle();
    expect((await threadList(ws.store, deviceId))[0]?.state).toBe("answering");
    answer(prompt, A, "from A");
    await settle();
    expect((await threadList(ws.store, deviceId))[0]?.state).toBe("unread");
  });
});

describe("which models the next message goes to", () => {
  it("is the chosen model until several are chosen, then those, on every device", async () => {
    const { actions, settle, ws, net, rejections } = await device(
      new SimNetwork({ SIMULATED_MODELS: `${A},${B},${C}` }),
    );
    await settle();
    expect(modelsToAsk(await answerOptions(ws.store))).toHaveLength(1);
    await actions.chooseCompare([B, C]);
    await settle();
    expect(rejections).toEqual([]);
    expect(modelsToAsk(await answerOptions(ws.store))).toEqual([B, C]);
    expect(net.snapshot().settings.compareModels).toBe(`${B},${C}`);
    await actions.chooseCompare([]);
    await settle();
    expect((await answerOptions(ws.store)).compare).toEqual([]);
  });

  it("turns on with the chosen model and the next one, and off below two", () => {
    const list = [A, B, C].map((id) => ({ id }));
    expect(toggleCompared({ models: list, modelId: B, compare: [] }, null)).toEqual([B, C]);
    expect(toggleCompared({ models: list, modelId: C, compare: [] }, null)).toEqual([C, A]);
    expect(toggleCompared({ models: list, modelId: A, compare: [A, B] }, C)).toEqual([A, B, C]);
    expect(toggleCompared({ models: list, modelId: A, compare: [A, B, C] }, B)).toEqual([A, C]);
    expect(toggleCompared({ models: list, modelId: A, compare: [A, B] }, B)).toEqual([]);
    expect(toggleCompared({ models: list, modelId: A, compare: [A, B] }, null)).toEqual([]);
  });

  it("names them in the room a chip has", () => {
    const opus = modelInfo("anthropic/claude-opus-5-6");
    const sonnet = modelInfo("anthropic/claude-sonnet-5-6");
    const haiku = modelInfo("anthropic/claude-haiku-5-5");
    if (!opus || !sonnet || !haiku) throw new Error("models");
    expect(chipLabel([opus])).toBe("Opus");
    expect(chipLabel([opus, sonnet])).toBe("Opus + Sonnet");
    expect(chipLabel([opus, sonnet, haiku])).toBe("3 models");
  });

  it("says how far a comparison has got", () => {
    expect(comparingLabel({ total: 3, ended: 0 })).toBe("Asking 3 models");
    expect(comparingLabel({ total: 3, ended: 1 })).toBe("1 of 3 answered");
    expect(comparingLabel({ total: 2, ended: 2 })).toBe("2 of 2 answered");
  });
});
