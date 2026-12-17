import type { RunEvent } from "@prism/protocol";
import { LocalStore, SyncClient, webSocketTransport } from "@prism/sync";
import { nodeDb } from "@prism/sync/testing";
import { uuidv7 } from "uuidv7";
import { describe, expect, it } from "vitest";

const BASE = () => process.env.PRISM_E2E_URL ?? "";

interface Session {
  token: string;
  userId: string;
  deviceId: string;
  workspaceId: string;
}

async function signIn(body: Partial<Session> = {}): Promise<Session> {
  const res = await fetch(`${BASE()}/dev/token`, { method: "POST", body: JSON.stringify(body) });
  expect(res.status).toBe(200);
  return (await res.json()) as Session;
}

async function device(s: Session) {
  const store = await LocalStore.open(nodeDb());
  const client = new SyncClient({
    store,
    transport: webSocketTransport({
      url: `${BASE().replace("http", "ws")}/v1/workspaces/${s.workspaceId}/sync`,
      getToken: () => s.token,
    }),
    fetchSnapshot: async () => {
      const res = await fetch(`${BASE()}/v1/workspaces/${s.workspaceId}/snapshot`, {
        headers: { Authorization: `Bearer ${s.token}` },
      });
      return res.json();
    },
  });
  client.start();
  return { s, store, client };
}

async function until<T>(fn: () => Promise<T | undefined | false>, ms = 10_000): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error("timed out");
    await new Promise((r) => setTimeout(r, 25));
  }
}

describe("end to end, against wrangler dev", () => {
  it("syncs a question between two devices and streams the answer to both", async () => {
    const a = await signIn();
    const b = await signIn({ workspaceId: a.workspaceId, userId: a.userId });
    const phone = await device(a);
    const laptop = await device(b);
    await until(
      async () => phone.client.currentStatus === "live" && laptop.client.currentStatus === "live",
    );

    const threadId = uuidv7();
    const questionId = uuidv7();
    const runId = uuidv7();
    const answerId = uuidv7();
    const base = () => ({ opId: uuidv7(), deviceId: a.deviceId, at: Date.now() });
    const sentAt = performance.now();
    await phone.client.mutate({ ...base(), type: "thread.create", threadId, title: null });
    await phone.client.mutate({
      ...base(),
      type: "message.append",
      message: {
        id: questionId,
        threadId,
        parentId: null,
        role: "user",
        parts: [{ type: "text", text: "Hello from e2e" }],
      },
    });
    const echoMs = performance.now() - sentAt;
    expect((await phone.store.messages(threadId)).map((m) => m.id)).toEqual([questionId]);
    await phone.client.mutate({
      ...base(),
      type: "run.start",
      runId,
      threadId,
      promptMessageId: questionId,
      answerMessageId: answerId,
      modelId: "sim/echo",
    });

    // The other device sees the question appear within the 500 ms budget on a local network.
    const seenAt = performance.now();
    await until(async () =>
      (await laptop.store.messages(threadId)).some((m) => m.id === questionId),
    );
    const crossDeviceMs = performance.now() - seenAt;

    // Stream the answer from the laptop, as a second device would.
    const res = await fetch(`${BASE()}/v1/runs/${runId}/events`, {
      headers: { Authorization: `Bearer ${b.token}` },
    });
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    const events = (await res.text())
      .split("\n")
      .filter((l) => l.startsWith("data: "))
      .map((l) => JSON.parse(l.slice(6)) as RunEvent);
    expect(events.at(-1)).toMatchObject({ type: "done", status: "done" });

    // Both devices end up with the saved answer.
    for (const d of [phone, laptop]) {
      await until(async () => (await d.store.messages(threadId)).some((m) => m.id === answerId));
    }
    expect(echoMs).toBeLessThan(50);
    expect(crossDeviceMs).toBeLessThan(500);
    phone.client.stop();
    laptop.client.stop();
  }, 30_000);
});
