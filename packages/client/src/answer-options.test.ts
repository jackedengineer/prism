// @vitest-environment node
import { COMPANIES, DEFAULT_MODEL } from "@prism/models";
import { createLogger, memorySink } from "@prism/observability";
import { SyncClient } from "@prism/sync";
import { nodeDb } from "@prism/sync/testing";
import { ManualTimers, SimNetwork } from "@prism/testing";
import { uuidv7 } from "uuidv7";
import { afterEach, describe, expect, it } from "vitest";
import { Actions } from "./actions";
import { answerOptions, mustAllow } from "./answer-options";
import { threadView } from "./queries";
import { Workspace } from "./workspace";

const log = createLogger({ service: "web-test", sink: memorySink(), level: "error" });
const opened: Workspace[] = [];
afterEach(() => {
  for (const w of opened.splice(0)) w.close();
});

const OPUS = "anthropic/claude-opus-5-6";
const SONNET = "anthropic/claude-sonnet-5-6";

/** A device on a server that is set up for Anthropic, unless told otherwise. */
async function device(env: ConstructorParameters<typeof SimNetwork>[0] = {}) {
  const net = new SimNetwork({ ENVIRONMENT: "staging", AI_COMPANIES: "anthropic", ...env });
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
  return { net, ws, settle, actions: new Actions(ws, deviceId) };
}

describe("what can answer", () => {
  it("starts on the default model before the server has said anything", async () => {
    const { ws } = await device();
    const o = await answerOptions(ws.store);
    expect(o).toMatchObject({ models: null, modelId: DEFAULT_MODEL });
  });

  it("keeps the server's list for when the device is offline", async () => {
    const { ws, settle } = await device();
    await settle();
    const o = await answerOptions(ws.store);
    expect(o.models?.map((m) => m.id)).toContain(SONNET);
    expect(o.models?.map((m) => m.provider)).not.toContain("sim");
  });

  it("uses the person's choice, on every device, and falls back when it can't be used", async () => {
    const { ws, settle, actions, net } = await device();
    await settle();
    await actions.chooseModel(SONNET);
    expect((await answerOptions(ws.store)).modelId).toBe(SONNET);
    await settle();
    expect(net.snapshot().settings.defaultModel).toBe(SONNET);

    const simulated = await device({ AI_COMPANIES: "" });
    await simulated.settle();
    await simulated.actions.chooseModel(SONNET);
    expect((await answerOptions(simulated.ws.store)).modelId).toBe("sim/echo");
  });
});

describe("permission", () => {
  it("is needed once for each company, before anything goes to it", async () => {
    const { ws, settle, actions, net } = await device();
    await settle();
    expect(mustAllow(await answerOptions(ws.store), OPUS)?.id).toBe("anthropic");
    expect(mustAllow(await answerOptions(ws.store), "sim/echo")).toBeNull();

    await actions.allowCompany("anthropic");
    // Straight away, before the server confirms: the yes and the message go together, in order.
    expect(mustAllow(await answerOptions(ws.store), OPUS)).toBeNull();
    await actions.startThread("Hello", OPUS);
    await settle();
    expect(net.startedRuns).toHaveLength(1);

    await actions.disallowCompany("anthropic");
    expect(mustAllow(await answerOptions(ws.store), OPUS)?.id).toBe("anthropic");
    await settle();
    expect(net.snapshot().settings["consent.anthropic"]).toBe("");
  });

  it("is asked for again when the wording has changed since", async () => {
    const { ws, settle, actions } = await device();
    await settle();
    await actions.allowCompany("anthropic");
    const o = await answerOptions(ws.store);
    const older = { ...o, consents: { anthropic: "2020-01-01" } };
    expect(mustAllow(o, OPUS)).toBeNull();
    expect(mustAllow(older, OPUS)).toBe(COMPANIES.anthropic);
  });

  it("keeps a question the server refused to pass on, with the reason and a way to try again", async () => {
    const { ws, settle, actions, net } = await device();
    await settle();
    const threadId = await actions.startThread("Hello", OPUS);
    await settle();
    expect(net.startedRuns).toEqual([]);
    const view = await threadView(ws.store, threadId);
    const answer = view?.answers.get(view.path[0]?.id ?? "");
    expect(answer?.status).toBe("failed");
    expect(answer?.error).toContain("Anthropic");
  });
});

describe("a later try that wrote nothing", () => {
  it("leaves the earlier answer on screen, with what went wrong", async () => {
    const { ws, settle, actions, net } = await device({ DAILY_LIMIT_MICROS: "300000" });
    await settle();
    await actions.allowCompany("anthropic");
    const threadId = await actions.startThread("Go on", OPUS);
    await settle();
    net.completeRun(net.startedRuns[0] ?? "", {
      status: "interrupted",
      parts: [{ type: "text", text: "Half" }],
      usage: { inputTokens: 1, outputTokens: 1, costMicros: 300_000 },
    });
    await settle();
    const cut = await threadView(ws.store, threadId);
    const promptId = cut?.path[0]?.id ?? "";
    const half = cut?.answers.get(promptId);
    if (!half) throw new Error("no answer");
    await actions.continueAnswer(threadId, half); // over the daily limit now
    await settle();
    const view = await threadView(ws.store, threadId);
    expect(view?.path).toHaveLength(2);
    const shown = view?.answers.get(promptId);
    expect(shown).toMatchObject({
      runId: half.runId,
      status: "interrupted",
      lastTry: { status: "failed", error: expect.stringContaining("today's allowance") },
    });
  });
});
