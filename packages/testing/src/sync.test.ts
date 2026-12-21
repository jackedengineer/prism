import type { ClientOp } from "@prism/protocol";
import { uuidv7 } from "uuidv7";
import { describe, expect, it } from "vitest";
import { SimDevice, SimNetwork } from "./index";

const at = () => Date.now();
const createThread = (deviceId: string, threadId = uuidv7()): ClientOp => ({
  opId: uuidv7(),
  deviceId,
  at: at(),
  type: "thread.create",
  threadId,
  title: null,
});
const append = (
  deviceId: string,
  threadId: string,
  parentId: string | null,
  id = uuidv7(),
): ClientOp => ({
  opId: uuidv7(),
  deviceId,
  at: at(),
  type: "message.append",
  message: { id, threadId, parentId, role: "user", parts: [{ type: "text", text: "hi" }] },
});

const startRun = (
  deviceId: string,
  threadId: string,
  promptMessageId: string,
  runId = uuidv7(),
  answerMessageId = uuidv7(),
): ClientOp => ({
  opId: uuidv7(),
  deviceId,
  at: at(),
  type: "run.start",
  runId,
  threadId,
  promptMessageId,
  answerMessageId,
  modelId: "sim/echo",
});

describe("sync client", () => {
  it("shows a change the moment it is made, before the server has seen it", async () => {
    const net = new SimNetwork();
    const phone = await SimDevice.create(net);
    phone.client.start();
    const threadId = uuidv7();
    const started = performance.now();
    await phone.client.mutate(createThread(phone.deviceId, threadId));
    const threads = await phone.store.threads();
    expect(performance.now() - started).toBeLessThan(50);
    expect(threads.map((t) => t.id)).toEqual([threadId]);
    expect(net.snapshot().threads).toHaveLength(0);
  });

  it("delivers a change to a second device and clears the outbox", async () => {
    const net = new SimNetwork();
    const phone = await SimDevice.create(net);
    const laptop = await SimDevice.create(net);
    phone.client.start();
    laptop.client.start();
    await SimDevice.settle(net, [phone, laptop]);
    const threadId = uuidv7();
    await phone.client.mutate(createThread(phone.deviceId, threadId));
    await SimDevice.settle(net, [phone, laptop]);
    expect((await laptop.store.threads()).map((t) => t.id)).toEqual([threadId]);
    expect(await phone.store.pending()).toEqual([]);
    expect(phone.status).toBe("live");
  });

  it("queues changes while offline and sends them in order after reconnecting", async () => {
    const net = new SimNetwork();
    const phone = await SimDevice.create(net);
    phone.client.start();
    await SimDevice.settle(net, [phone]);
    net.cut(phone.deviceId);
    const threadId = uuidv7();
    const m1 = uuidv7();
    await phone.client.mutate(createThread(phone.deviceId, threadId));
    await phone.client.mutate(append(phone.deviceId, threadId, null, m1));
    await phone.client.mutate(append(phone.deviceId, threadId, m1));
    expect(await phone.store.messages(threadId)).toHaveLength(2);
    await SimDevice.settle(net, [phone]);
    expect(net.snapshot().messages).toHaveLength(2);
    expect(await phone.store.pending()).toEqual([]);
    expect(phone.rejected).toEqual([]);
  });

  it("removes a rejected change and reports it so the user can copy the text", async () => {
    const net = new SimNetwork();
    const phone = await SimDevice.create(net);
    phone.client.start();
    await SimDevice.settle(net, [phone]);
    const bad = append(phone.deviceId, uuidv7(), null);
    await phone.client.mutate(bad);
    await SimDevice.settle(net, [phone]);
    expect(phone.rejected.map((r) => r.op.opId)).toEqual([bad.opId]);
    expect(await phone.store.pending()).toEqual([]);
  });

  it("does not apply a change twice when the ack is lost and it is sent again", async () => {
    const net = new SimNetwork();
    const phone = await SimDevice.create(net);
    phone.client.start();
    await SimDevice.settle(net, [phone]);
    await phone.client.mutate(createThread(phone.deviceId));
    await phone.client.idle();
    net.toServer(phone.deviceId); // server applies it
    net.cut(phone.deviceId); // the ack and change never arrive
    await SimDevice.settle(net, [phone]);
    expect(net.snapshot().seq).toBe(1);
    expect(await phone.store.position()).toMatchObject({ lastSeq: 1 });
    expect(phone.rejected).toEqual([]);
  });

  it("starts over from a fresh copy after a restore, and replays what it hadn't sent", async () => {
    const net = new SimNetwork();
    const phone = await SimDevice.create(net);
    phone.client.start();
    await SimDevice.settle(net, [phone]);
    const kept = uuidv7();
    await phone.client.mutate(createThread(phone.deviceId, kept));
    await SimDevice.settle(net, [phone]);
    net.cut(phone.deviceId);
    // The workspace is restored: the epoch goes up.
    net.db.exec("UPDATE meta SET value = '2' WHERE key = 'epoch'");
    const unsent = uuidv7();
    await phone.client.mutate(createThread(phone.deviceId, unsent));
    await SimDevice.settle(net, [phone]);
    expect(await phone.store.position()).toMatchObject({ epoch: 2 });
    expect(new Set((await phone.store.threads()).map((t) => t.id))).toEqual(
      new Set([kept, unsent]),
    );
    expect(await phone.store.pending()).toEqual([]);
  });

  it("stops syncing and says so when the app is too old", async () => {
    const net = new SimNetwork();
    const phone = await SimDevice.create(net);
    phone.client.start();
    await phone.client.idle();
    net.toClient(phone.deviceId);
    await phone.client.idle();
    // Rewrite the hello in flight to an unknown protocol version.
    const link = (net as unknown as { links: Map<string, { toServer: string[] }> }).links.get(
      phone.deviceId,
    );
    if (link) link.toServer = link.toServer.map((f) => f.replace('"protocol":1', '"protocol":99'));
    await SimDevice.settle(net, [phone]);
    expect(phone.fatal[0]?.code).toBe("unsupported_protocol");
    expect(phone.status).toBe("stopped");
  });

  it("clears a repeated change from the outbox when the server already had it", async () => {
    const net = new SimNetwork();
    const phone = await SimDevice.create(net);
    phone.client.start();
    const threadId = uuidv7();
    const q = uuidv7();
    await phone.client.mutate(createThread(phone.deviceId, threadId));
    await phone.client.mutate(append(phone.deviceId, threadId, null, q));
    const first = startRun(phone.deviceId, threadId, q);
    await phone.client.mutate(first);
    await SimDevice.settle(net, [phone]);
    // A second tap sends the same answer request under a new change id.
    if (first.type !== "run.start") throw new Error("unreachable");
    await phone.client.mutate({ ...first, opId: uuidv7() });
    await SimDevice.settle(net, [phone]);
    expect(await phone.store.pending()).toEqual([]);
  });

  it("moves the thread on at once when a follow-up replies to the latest answer", async () => {
    const net = new SimNetwork();
    const phone = await SimDevice.create(net);
    phone.client.start();
    const threadId = uuidv7();
    const q = uuidv7();
    const answerId = uuidv7();
    const runId = uuidv7();
    await phone.client.mutate(createThread(phone.deviceId, threadId));
    await phone.client.mutate(append(phone.deviceId, threadId, null, q));
    await phone.client.mutate(startRun(phone.deviceId, threadId, q, runId, answerId));
    await SimDevice.settle(net, [phone]);
    net.completeRun(runId, { status: "done", parts: [{ type: "text", text: "answer" }] });
    await SimDevice.settle(net, [phone]);
    net.cut(phone.deviceId);
    const followUp = uuidv7();
    await phone.client.mutate(append(phone.deviceId, threadId, answerId, followUp));
    const [t] = await phone.store.threads();
    expect(t?.head_message_id).toBe(followUp);
  });

  it("reconnects with a new token instead of stopping when the server says the session expired", async () => {
    const net = new SimNetwork();
    let refused = 0;
    const phone = await SimDevice.create(net, undefined, { onTokenRefused: () => refused++ });
    phone.client.start();
    await SimDevice.settle(net, [phone]);
    const link = (net as unknown as { links: Map<string, { toClient: string[] }> }).links.get(
      phone.deviceId,
    );
    link?.toClient.push(
      JSON.stringify({
        type: "error",
        error: { code: "unauthorized", message: "expired", retryable: true, action: "sign_in" },
      }),
    );
    await SimDevice.settle(net, [phone]);
    expect(phone.fatal).toEqual([]);
    expect(phone.status).toBe("live");
    // The cached token is dropped, so a device whose clock thinks it is still valid asks again.
    expect(refused).toBe(1);
  });

  it("sends a device that is behind the kept history a fresh copy", async () => {
    const net = new SimNetwork();
    const phone = await SimDevice.create(net);
    const laptop = await SimDevice.create(net);
    phone.client.start();
    laptop.client.start();
    await phone.client.mutate(createThread(phone.deviceId));
    await SimDevice.settle(net, [phone, laptop]);
    net.cut(laptop.deviceId);
    await phone.client.mutate(createThread(phone.deviceId));
    await phone.client.mutate(createThread(phone.deviceId));
    await SimDevice.settle(net, [phone]);
    expect(net.store.prune(0).ops).toBe(2);
    await SimDevice.settle(net, [phone, laptop]);
    expect(await laptop.store.threads()).toHaveLength(3);
    expect(await laptop.store.position()).toMatchObject({ lastSeq: 3 });
  });

  it("sends changes another tab wrote into the shared database when kicked", async () => {
    const net = new SimNetwork();
    const leader = await SimDevice.create(net);
    leader.client.start();
    await SimDevice.settle(net, [leader]);
    // A second tab writes straight into the same store, without its own connection.
    await leader.store.enqueue(createThread(leader.deviceId));
    leader.client.kick();
    await SimDevice.settle(net, [leader]);
    expect(net.snapshot().threads).toHaveLength(1);
    expect(await leader.store.pending()).toEqual([]);
  });
});
