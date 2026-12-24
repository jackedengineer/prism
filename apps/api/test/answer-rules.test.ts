import { runInDurableObject } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { COMPANIES, MAX_INPUT_TOKENS } from "@prism/models";
import type { ClientOp, RunEvent, ServerMessage, Usage } from "@prism/protocol";
import { uuidv7 } from "uuidv7";
import { describe, expect, it } from "vitest";
import { type AnswerPolicy, policyFrom } from "../src/workspace/policy";
import { WorkspaceStore } from "../src/workspace/store";
import { BASE, Device, ops, type Session, signIn } from "./helpers";

const OPUS = "anthropic/claude-opus-5-6";
const VERSION = COMPANIES.anthropic.consentVersion;
const NOON = Date.UTC(2026, 11, 22, 12);
const DAY = 24 * 60 * 60 * 1000;

const setting = (deviceId: string, key: string, value: string): ClientOp => ({
  opId: uuidv7(),
  deviceId,
  at: Date.now(),
  type: "setting.set",
  key,
  value,
});
const allow = (deviceId: string) => setting(deviceId, "consent.anthropic", VERSION);

/** The store of a fresh workspace, with the rules and the clock under the test's control. */
async function withStore(
  policy: Partial<AnswerPolicy>,
  body: (t: {
    store: WorkspaceStore;
    clock: { now: number };
    /** Asks a question in a new thread and returns what became of the answer. */
    ask: (modelId?: string, text?: string) => Asked;
    allow: () => void;
    spent: () => number;
  }) => void,
): Promise<void> {
  await runInDurableObject(env.WORKSPACE.getByName(uuidv7()), (_i, state) => {
    const clock = { now: NOON };
    const store = new WorkspaceStore(
      state.storage.sql,
      (fn) => state.storage.transactionSync(fn),
      () => clock.now,
      { ...policyFrom({ ENVIRONMENT: "staging", AI_COMPANIES: "anthropic" }), ...policy },
    );
    const device = uuidv7();
    body({
      store,
      clock,
      allow: () => expect(store.apply(allow(device)).ok).toBe(true),
      spent: () =>
        state.storage.sql.exec<{ m: number | null }>("SELECT SUM(micros) AS m FROM spend").one()
          .m ?? 0,
      ask: (modelId = OPUS, text = "What is a prism?") => {
        const threadId = uuidv7();
        const question = ops.append(device, threadId, null, text);
        store.apply(ops.createThread(device, threadId));
        store.apply(question);
        const questionId = question.type === "message.append" ? question.message.id : "";
        const start = ops.startRun(device, threadId, questionId, modelId);
        const result = store.apply(start);
        if (!result.ok) throw new Error(result.error.message);
        const runId = start.type === "run.start" ? start.runId : "";
        const update = result.changes.at(-1)?.op;
        return {
          runId,
          threadId,
          started: result.effects.some((e) => e.kind === "dispatchRun"),
          refusal: result.refused,
          error: update?.type === "run.update" ? update.error : undefined,
        };
      },
    });
  });
}
interface Asked {
  runId: string;
  threadId: string;
  started: boolean;
  refusal: string | undefined;
  error: string | undefined;
}

const cost = (costMicros: number): Usage => ({ inputTokens: 1, outputTokens: 1, costMicros });

describe("which models can answer", () => {
  it("offers each set-up company's models, and simulated ones only where there are none", () => {
    expect(policyFrom({ ENVIRONMENT: "staging", AI_COMPANIES: "anthropic" }).offered).toEqual([
      "anthropic/claude-opus-5-6",
      "anthropic/claude-sonnet-5-6",
      "anthropic/claude-haiku-5-5",
    ]);
    expect(policyFrom({ ENVIRONMENT: "staging" }).offered).toEqual(["sim/echo"]);
    expect(policyFrom({ ENVIRONMENT: "production" }).offered).toEqual([]);
    expect(policyFrom({ ENVIRONMENT: "production" }).accepts("sim/echo")).toBe(false);
  });

  it("falls back to a safe daily limit when the setting isn't a number", () => {
    const limit = policyFrom({ ENVIRONMENT: "staging", DAILY_LIMIT_MICROS: "lots" });
    expect(limit.dailyLimitMicros).toBe(1_000_000);
  });

  it("keeps the question and says so when the model isn't set up here", () =>
    withStore(policyFrom({ ENVIRONMENT: "staging" }), ({ ask, allow }) => {
      allow();
      const r = ask();
      expect(r).toMatchObject({ started: false, refusal: "model_unavailable" });
      expect(r.error).toContain("Pick another model");
    }));

  it("tells a device which models it can use when it connects", async () => {
    const d = await Device.connect(await signIn());
    await d.hello();
    expect(d.received[0]).toMatchObject({
      type: "welcome",
      models: expect.arrayContaining([OPUS]),
    });
    d.close();
  });
});

describe("permission", () => {
  it("sends nothing to a company the person hasn't allowed", () =>
    withStore({}, ({ ask, allow }) => {
      const before = ask();
      expect(before).toMatchObject({ started: false, refusal: "no_permission" });
      expect(before.error).toContain("Anthropic");
      allow();
      expect(ask()).toMatchObject({ started: true, refusal: undefined });
    }));

  it("needs no permission for simulated answers, which go nowhere", () =>
    withStore({}, ({ ask }) => expect(ask("sim/echo").started).toBe(true)));

  it("stops at once when permission is withdrawn, and keeps the history of both", async () => {
    await runInDurableObject(env.WORKSPACE.getByName(uuidv7()), (_i, state) => {
      const store = new WorkspaceStore(
        state.storage.sql,
        (fn) => state.storage.transactionSync(fn),
        () => NOON,
      );
      const device = uuidv7();
      store.apply(allow(device));
      store.apply(setting(device, "consent.anthropic", ""));
      const rows = state.storage.sql
        .exec("SELECT company, version, device_id, at FROM consents ORDER BY id")
        .toArray();
      expect(rows).toEqual([
        { company: "anthropic", version: VERSION, device_id: device, at: NOON },
        { company: "anthropic", version: "", device_id: device, at: NOON },
      ]);
    });
    await withStore({}, ({ store, ask, allow }) => {
      allow();
      store.apply(setting(uuidv7(), "consent.anthropic", ""));
      expect(ask().refusal).toBe("no_permission");
    });
  });

  it("refuses a yes to wording that isn't the current one", () =>
    withStore({}, ({ store }) => {
      const r = store.apply(setting(uuidv7(), "consent.anthropic", "2020-01-01"));
      expect(r).toMatchObject({ ok: false, error: { action: "update_app" } });
    }));

  it("refuses settings it doesn't know, and a default model that doesn't exist", () =>
    withStore({}, ({ store }) => {
      expect(store.apply(setting(uuidv7(), "consent.nobody", VERSION)).ok).toBe(false);
      expect(store.apply(setting(uuidv7(), "dailyLimit", "9")).ok).toBe(false);
      expect(store.apply(setting(uuidv7(), "defaultModel", "nobody/nothing")).ok).toBe(false);
      expect(store.apply(setting(uuidv7(), "defaultModel", OPUS)).ok).toBe(true);
    }));
});

describe("spending", () => {
  it("holds the most an answer can cost, then keeps only what it did cost", () =>
    withStore({}, ({ store, ask, allow, spent }) => {
      allow();
      const r = ask();
      expect(spent()).toBeGreaterThan(320_000);
      store.completeRun(r.runId, { status: "done", parts: [], usage: cost(1_600) });
      expect(spent()).toBe(1_600);
    }));

  it("lets nobody pass the day's limit by more than one answer, however many start at once", () =>
    withStore({ dailyLimitMicros: 1_000_000 }, ({ ask, allow, spent }) => {
      allow();
      const started = Array.from({ length: 10 }, () => ask()).filter((r) => r.started);
      expect(started).toHaveLength(4);
      expect(spent()).toBeLessThan(1_000_000 + 400_000);
      const refused = ask();
      expect(refused.refusal).toBe("daily_limit");
      // In words, with no amount of money: the apps show a share of the day's allowance.
      expect(refused.error).toBe(
        "You've used today's allowance. You can ask again after midnight UTC.",
      );
    }));

  it("says what today's answers have cost, the limit, and when the day ends", () =>
    withStore({ dailyLimitMicros: 1_000_000 }, ({ store, ask, allow, clock }) => {
      expect(store.allowance()).toEqual({
        spentMicros: 0,
        limitMicros: 1_000_000,
        resetsAt: Date.UTC(2026, 11, 23),
      });
      allow();
      const r = ask();
      // Counted at the most it can cost while it is written, as the limit counts it.
      expect(store.allowance().spentMicros).toBeGreaterThan(320_000);
      store.completeRun(r.runId, { status: "done", parts: [], usage: cost(1_600) });
      expect(store.allowance().spentMicros).toBe(1_600);
      clock.now += DAY;
      expect(store.allowance()).toMatchObject({ spentMicros: 0, resetsAt: Date.UTC(2026, 11, 24) });
    }));

  it("starts again the next day (UTC), and settles an answer on the day it began", () =>
    withStore({ dailyLimitMicros: 300_000 }, ({ store, ask, allow, clock }) => {
      allow();
      const late = ask();
      expect(ask().refusal).toBe("daily_limit");
      clock.now += DAY;
      const next = ask();
      expect(next.started).toBe(true);
      store.completeRun(late.runId, { status: "done", parts: [], usage: cost(1_000) });
      // Today's hold is untouched by yesterday's answer finishing.
      expect(ask().refusal).toBe("daily_limit");
    }));

  it("gives the hold back when the company never charged, and keeps it when we can't know", () =>
    withStore({}, ({ store, ask, allow, spent }) => {
      allow();
      store.completeRun(ask().runId, { status: "failed", parts: [], error: "Busy" });
      expect(spent()).toBe(0);
      store.completeRun(ask().runId, { status: "interrupted", parts: [] });
      expect(spent()).toBeGreaterThan(320_000);
    }));

  it("doesn't count simulated answers", () =>
    withStore({ dailyLimitMicros: 1 }, ({ ask, spent }) => {
      expect(ask("sim/echo").started).toBe(true);
      expect(ask("sim/echo").started).toBe(true);
      expect(spent()).toBe(0);
    }));

  it("refuses a thread too long to send, and says what to do", () =>
    withStore({ dailyLimitMicros: 1e12 }, ({ ask, allow }) => {
      allow();
      const r = ask(OPUS, "word ".repeat(MAX_INPUT_TOKENS));
      expect(r.refusal).toBe("too_long");
      expect(r.error).toContain("new thread");
    }));
});

describe("answers from Anthropic, end to end", () => {
  async function asked(text: string) {
    const s = await signIn();
    const d = await Device.connect(s);
    await d.hello();
    const threadId = uuidv7();
    const question = ops.append(s.deviceId, threadId, null, text);
    const questionId = question.type === "message.append" ? question.message.id : "";
    const start = ops.startRun(s.deviceId, threadId, questionId, OPUS);
    const runId = start.type === "run.start" ? start.runId : "";
    await d.push(allow(s.deviceId), ops.createThread(s.deviceId, threadId), question, start);
    return { s, d, runId, threadId };
  }
  const ended = (runId: string) => (m: ServerMessage) =>
    m.type === "changes" &&
    m.changes.some(
      (c) =>
        c.op.type === "run.update" &&
        c.op.runId === runId &&
        !["queued", "running"].includes(c.op.status),
    );
  const outcome = (d: Device, runId: string) => {
    const op = d
      .changes()
      .map((c) => c.op)
      .filter((o) => o.type === "run.update")
      .filter((o) => o.runId === runId)
      .at(-1);
    const saved = d
      .changes()
      .flatMap((c) =>
        c.op.type === "message.append" && c.op.message.role === "assistant" ? [c.op.message] : [],
      )[0];
    const text = saved?.parts.map((p) => (p.type === "text" ? p.text : "")).join("");
    return { status: op?.status, usage: op?.usage, error: op?.error, text };
  };
  async function events(s: Session, runId: string): Promise<RunEvent[]> {
    const res = await exports.default.fetch(`${BASE}/v1/runs/${runId}/events`, {
      headers: { Authorization: `Bearer ${s.token}` },
    });
    return (await res.text())
      .split("\n")
      .filter((l) => l.startsWith("data: "))
      .map((l) => JSON.parse(l.slice(6)) as RunEvent);
  }

  it("saves the answer with its real cost", async () => {
    const { d, runId } = await asked("What is a prism?");
    await d.next(ended(runId));
    expect(outcome(d, runId)).toEqual({
      status: "done",
      text: "Claude read 1 messages. You asked: What is a prism?",
      usage: { inputTokens: 100, outputTokens: 60, costMicros: 1_600 },
      error: undefined,
    });
    d.close();
  });

  it("marks a declined answer blocked, and keeps none of its text anywhere", async () => {
    const { s, d, runId } = await asked("[refuse-midway]");
    await d.next(ended(runId));
    const r = outcome(d, runId);
    expect(r.status).toBe("blocked");
    expect(r.text).toBeUndefined();
    expect(r.error).toContain("declined");
    expect(r.usage?.costMicros).toBe(1_600);
    expect(JSON.stringify(await events(s, runId))).not.toContain("Some of an answer");
    d.close();
  });

  it("charges for silent thinking when an answer is stopped before its first word", async () => {
    const { s, d, runId } = await asked("[think-forever]");
    await new Promise((r) => setTimeout(r, 100));
    await d.push(ops.stopRun(s.deviceId, runId));
    await d.next(ended(runId));
    const r = outcome(d, runId);
    expect(r.status).toBe("stopped");
    expect(r.usage).toMatchObject({ inputTokens: 100, estimated: true });
    d.close();
  });

  it("says the company is busy when it is, without repeating the question", async () => {
    const { d, runId } = await asked("[overloaded] my secret plan");
    await d.next(ended(runId));
    const r = outcome(d, runId);
    expect(r.status).toBe("failed");
    expect(r.error).toContain("Anthropic is very busy");
    expect(r.error).not.toContain("secret");
    d.close();
  });
});

describe("several models on one question", () => {
  const SIMS = ["sim/echo", "sim/fail-early", "sim/cutoff", "sim/stall"];

  /** A question in a new thread, and a way to ask one more model about it. */
  const question = (store: WorkspaceStore) => {
    const device = uuidv7();
    const threadId = uuidv7();
    const q = ops.append(device, threadId, null, "Which is right?");
    store.apply(ops.createThread(device, threadId));
    store.apply(q);
    const questionId = q.type === "message.append" ? q.message.id : "";
    return (modelId: string, beside = true) =>
      store.apply(ops.startRun(device, threadId, questionId, modelId, uuidv7(), beside));
  };

  it("starts an answer from each of up to four models, and refuses a fifth", () =>
    withStore({}, ({ store, allow }) => {
      allow();
      const ask = question(store);
      for (const id of SIMS) {
        const r = ask(id);
        expect(r.ok && r.effects.some((e) => e.kind === "dispatchRun")).toBe(true);
      }
      expect(ask(OPUS)).toMatchObject({ ok: false, error: { code: "bad_request" } });
    }));

  it("records which answers were asked for beside others, for the answer's log line", () =>
    withStore({}, ({ store }) => {
      const device = uuidv7();
      const threadId = uuidv7();
      const q = ops.append(device, threadId, null, "Which is right?");
      store.apply(ops.createThread(device, threadId));
      store.apply(q);
      const questionId = q.type === "message.append" ? q.message.id : "";
      const [alone, beside] = [uuidv7(), uuidv7()];
      store.apply(ops.startRun(device, threadId, questionId, "sim/echo", alone));
      store.apply(ops.startRun(device, threadId, questionId, "sim/cutoff", beside, true));
      expect(store.findRun(alone)?.beside).toBe(false);
      expect(store.findRun(beside)?.beside).toBe(true);
    }));

  it("lets a model already among them be asked again", () =>
    withStore({}, ({ store }) => {
      const ask = question(store);
      for (const id of SIMS) ask(id);
      expect(ask("sim/cutoff").ok).toBe(true);
    }));

  it("counts only the answers on show: asking again without beside starts over", () =>
    withStore({}, ({ store, allow }) => {
      allow();
      const ask = question(store);
      for (const id of SIMS) ask(id);
      expect(ask(OPUS, false).ok).toBe(true);
      expect(ask("sim/echo").ok).toBe(true);
    }));

  it("says in a full copy which answers were asked for beside the others", () =>
    withStore({}, ({ store }) => {
      const ask = question(store);
      ask("sim/echo", false);
      ask("sim/cutoff");
      const rows = store.snapshot().runs.map((r) => [r.model_id, r.beside]);
      expect(rows).toEqual([
        ["sim/echo", 0],
        ["sim/cutoff", 1],
      ]);
    }));

  it("holds each answer against today's allowance on its own", () =>
    withStore({ dailyLimitMicros: 300_000 }, ({ store, allow }) => {
      allow();
      const ask = question(store);
      const first = ask(OPUS);
      const second = ask("anthropic/claude-sonnet-5-6");
      expect(first.ok && first.refused).toBeUndefined();
      expect(second.ok && second.refused).toBe("daily_limit");
    }));

  it("saves the models to ask together only as two to four known models, each once", () =>
    withStore({}, ({ store }) => {
      const set = (value: string) => store.apply(setting(uuidv7(), "compareModels", value)).ok;
      expect(set("sim/echo,sim/cutoff")).toBe(true);
      expect(set("")).toBe(true);
      expect(set("sim/echo")).toBe(false);
      expect(set("sim/echo,sim/echo")).toBe(false);
      expect(set("sim/echo,nobody/nothing")).toBe(false);
      expect(set([...SIMS, OPUS].join(","))).toBe(false);
    }));
});

describe("which models are listed", () => {
  it("lists the simulated models it is told to where no company is set up, never in production", () => {
    const named = { SIMULATED_MODELS: "sim/echo, sim/cutoff, anthropic/claude-opus-5-6, x" };
    expect(policyFrom(named).offered).toEqual(["sim/echo", "sim/cutoff"]);
    expect(policyFrom({}).offered).toEqual(["sim/echo"]);
    expect(policyFrom({ ...named, ENVIRONMENT: "production" }).offered).toEqual([]);
    expect(policyFrom({ ...named, AI_COMPANIES: "anthropic" }).offered).not.toContain("sim/echo");
  });
});
