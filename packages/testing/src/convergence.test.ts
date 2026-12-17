import type { ClientOp, RunStatus } from "@prism/protocol";
import * as fc from "fast-check";
import { uuidv7 } from "uuidv7";
import { describe, expect, it } from "vitest";
import { SimDevice, SimNetwork } from "./index";

/**
 * Architecture §19: random changes and random disconnects on several devices; once the
 * network is quiet, every device must hold exactly what the server holds.
 * PRISM_FC_RUNS sets the number of cases (10,000 before a release).
 */
const RUNS = Number(process.env.PRISM_FC_RUNS ?? 150);

// Repeats weight the mix towards conversations, which is where the rules are subtle.
const OP_KINDS = [
  "createThread",
  "append",
  "append",
  "append",
  "appendBranch",
  "appendBranch",
  "runStart",
  "runStart",
  "rename",
  "pin",
  "read",
  "setHead",
  "delete",
  "draft",
  "clearDraft",
  "setting",
  "runStart",
  "runStop",
] as const;

type Action =
  | { kind: "mutate"; dev: number; op: (typeof OP_KINDS)[number]; pick: number }
  | { kind: "toServer"; dev: number; n: number }
  | { kind: "toClient"; dev: number; n: number }
  | { kind: "catchUp"; dev: number }
  | { kind: "cut"; dev: number }
  | { kind: "reconnect"; dev: number }
  | {
      kind: "finishRun";
      pick: number;
      status: "done" | "interrupted" | "failed";
      withText: boolean;
    };

const action = (devices: number): fc.Arbitrary<Action> => {
  const dev = fc.integer({ min: 0, max: devices - 1 });
  const pick = fc.nat({ max: 1000 });
  return fc.oneof(
    {
      weight: 6,
      arbitrary: fc.record({
        kind: fc.constant("mutate" as const),
        dev,
        op: fc.constantFrom(...OP_KINDS),
        pick,
      }),
    },
    {
      weight: 3,
      arbitrary: fc.record({
        kind: fc.constant("toServer" as const),
        dev,
        n: fc.integer({ min: 1, max: 3 }),
      }),
    },
    {
      weight: 3,
      arbitrary: fc.record({
        kind: fc.constant("toClient" as const),
        dev,
        n: fc.integer({ min: 1, max: 3 }),
      }),
    },
    { weight: 3, arbitrary: fc.record({ kind: fc.constant("catchUp" as const), dev }) },
    { weight: 1, arbitrary: fc.record({ kind: fc.constant("cut" as const), dev }) },
    { weight: 1, arbitrary: fc.record({ kind: fc.constant("reconnect" as const), dev }) },
    {
      weight: 2,
      arbitrary: fc.record({
        kind: fc.constant("finishRun" as const),
        pick,
        status: fc.constantFrom("done" as const, "interrupted" as const, "failed" as const),
        withText: fc.boolean(),
      }),
    },
  );
};

const choose = <T>(xs: readonly T[], pick: number): T | undefined =>
  xs.length ? xs[pick % xs.length] : undefined;

/** Builds a plausible change from what this device can see right now. */
async function makeOp(d: SimDevice, kind: Action & { kind: "mutate" }): Promise<ClientOp | null> {
  const base = { opId: uuidv7(), deviceId: d.deviceId, at: 1 };
  const threads = await d.store.threads();
  const thread = choose(threads, kind.pick);
  const messages = thread ? await d.store.messages(thread.id) : [];
  const userMessages = messages.filter((m) => m.role === "user");
  const needsThread = !["createThread", "draft", "clearDraft", "setting", "runStop"].includes(
    kind.op,
  );
  if (needsThread && !thread) {
    return { ...base, type: "thread.create", threadId: uuidv7(), title: null };
  }
  switch (kind.op) {
    case "createThread":
      return {
        ...base,
        type: "thread.create",
        threadId: uuidv7(),
        title: kind.pick % 3 === 0 ? "Plans" : null,
      };
    case "append":
    case "appendBranch": {
      if (!thread) return null;
      const parentId =
        kind.op === "append"
          ? thread.head_message_id
          : (choose(messages, kind.pick >> 2)?.id ?? null);
      return {
        ...base,
        type: "message.append",
        message: {
          id: uuidv7(),
          threadId: thread.id,
          parentId,
          role: "user",
          parts: [{ type: "text", text: `m${kind.pick}` }],
        },
      };
    }
    case "rename":
      return thread
        ? { ...base, type: "thread.rename", threadId: thread.id, title: `T${kind.pick}` }
        : null;
    case "pin":
      return thread
        ? { ...base, type: "thread.pin", threadId: thread.id, pinned: kind.pick % 2 === 0 }
        : null;
    case "read":
      return thread
        ? { ...base, type: "thread.read", threadId: thread.id, readAt: kind.pick }
        : null;
    case "setHead": {
      const m = choose(userMessages, kind.pick >> 1);
      return thread && m
        ? { ...base, type: "thread.setHead", threadId: thread.id, headMessageId: m.id }
        : null;
    }
    case "delete":
      return thread && kind.pick % 4 === 0
        ? { ...base, type: "thread.delete", threadId: thread.id }
        : null;
    case "draft":
      return {
        ...base,
        type: "draft.upsert",
        threadId: kind.pick % 2 ? (thread?.id ?? null) : null,
        text: `d${kind.pick}`,
      };
    case "clearDraft":
      return { ...base, type: "draft.delete", threadId: thread?.id ?? null };
    case "setting":
      return { ...base, type: "setting.set", key: "defaultModel", value: `sim/m${kind.pick % 3}` };
    case "runStart":
      if (thread && !thread.head_message_id) {
        return {
          ...base,
          type: "message.append",
          message: {
            id: uuidv7(),
            threadId: thread.id,
            parentId: null,
            role: "user",
            parts: [{ type: "text", text: "q" }],
          },
        };
      }
      return thread?.head_message_id
        ? {
            ...base,
            type: "run.start",
            runId: uuidv7(),
            threadId: thread.id,
            promptMessageId: thread.head_message_id,
            answerMessageId: uuidv7(),
            modelId: "sim/echo",
          }
        : null;
    case "runStop": {
      const runs = await d.store.confirmed((tx) =>
        tx.all<{ id: string }>("SELECT id FROM runs ORDER BY id"),
      );
      const r = choose(runs, kind.pick);
      return r ? { ...base, type: "run.stop", runId: r.id } : null;
    }
  }
}

const TABLES: Record<string, string> = {
  threads: "SELECT * FROM threads ORDER BY id",
  messages: "SELECT * FROM messages ORDER BY id",
  runs: "SELECT id, thread_id, prompt_message_id, answer_message_id, model_id, status, usage, error FROM runs ORDER BY id",
  drafts: "SELECT * FROM drafts ORDER BY thread_key, device_id",
  settings: "SELECT * FROM settings ORDER BY key",
};

async function run(deviceCount: number, actions: Action[]): Promise<void> {
  const net = new SimNetwork();
  const devices: SimDevice[] = [];
  for (let i = 0; i < deviceCount; i++) devices.push(await SimDevice.create(net));
  for (const d of devices) d.client.start();
  try {
    await play(net, devices, actions);
  } finally {
    for (const d of devices) await d.close();
    net.close();
  }
}

async function play(net: SimNetwork, devices: SimDevice[], actions: Action[]): Promise<void> {
  const finished = new Set<string>();

  for (const a of actions) {
    const d = "dev" in a ? devices[a.dev] : undefined;
    switch (a.kind) {
      case "mutate": {
        if (!d) break;
        const op = await makeOp(d, a);
        if (op) await d.client.mutate(op);
        break;
      }
      case "toServer":
        if (d) net.toServer(d.deviceId, a.n);
        break;
      case "toClient":
        if (d) {
          net.toClient(d.deviceId, a.n);
          await d.client.idle();
        }
        break;
      case "catchUp":
        if (d) await SimDevice.settle(net, [d]);
        break;
      case "cut":
        if (d) net.cut(d.deviceId);
        break;
      case "reconnect":
        if (d && !net.isConnected(d.deviceId)) d.timers.fireAll();
        break;
      case "finishRun": {
        const open = net.startedRuns.filter((r) => !finished.has(r));
        const runId = choose(open, a.pick);
        if (!runId) break;
        finished.add(runId);
        const status: RunStatus = a.status;
        net.completeRun(runId, {
          status,
          parts: a.withText ? [{ type: "text", text: "answer" }] : [],
        });
        break;
      }
    }
    for (const dev of devices) await dev.client.idle();
  }

  await SimDevice.settle(net, devices);
  // Answers still running finish now, while devices are listening.
  for (const runId of net.startedRuns.filter((r) => !finished.has(r))) {
    net.completeRun(runId, { status: "done", parts: [{ type: "text", text: "late answer" }] });
  }
  await SimDevice.settle(net, devices);

  const server: Record<string, unknown[]> = {};
  for (const [t, q] of Object.entries(TABLES)) server[t] = net.db.prepare(q).all();
  const head = net.store.headSeq();
  for (const d of devices) {
    expect(await d.store.pending()).toEqual([]);
    expect(await d.store.position()).toEqual({ lastSeq: head, epoch: 1 });
    for (const [t, q] of Object.entries(TABLES)) {
      expect(await d.store.confirmed((tx) => tx.all(q)), `${t} on a device`).toEqual(server[t]);
    }
  }
}

describe("convergence", () => {
  it("every device ends up with the server's data, whatever the order of events", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc
          .integer({ min: 2, max: 4 })
          .chain((n) =>
            fc.tuple(
              fc.constant(n),
              fc.array(action(n), { minLength: 10, maxLength: 150, size: "large" }),
            ),
          ),
        async ([n, actions]) => run(n, actions),
      ),
      {
        numRuns: RUNS,
        // Replay a failure: PRISM_FC_SEED and PRISM_FC_PATH from the failure report.
        ...(process.env.PRISM_FC_SEED
          ? {
              seed: Number(process.env.PRISM_FC_SEED),
              path: process.env.PRISM_FC_PATH ?? "",
              endOnFailure: true,
            }
          : {}),
      },
    );
  }, 600_000);
});
