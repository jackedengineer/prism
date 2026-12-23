import { runInDurableObject } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { PROTOCOL_VERSION } from "@prism/protocol";
import { uuidv7 } from "uuidv7";
import { describe, expect, it } from "vitest";
import { BASE, Device, ops, signIn } from "./helpers";

describe("HTTP basics", () => {
  it("answers health checks", async () => {
    const res = await exports.default.fetch(`${BASE}/health`);
    expect(res.status).toBe(200);
    expect(res.headers.get("traceparent")).toMatch(/^00-[0-9a-f]{32}-/);
  });

  it("keeps the caller's trace id when one is sent", async () => {
    const traceparent = `00-${"a".repeat(32)}-${"b".repeat(16)}-01`;
    const res = await exports.default.fetch(`${BASE}/health`, { headers: { traceparent } });
    expect(res.headers.get("traceparent")).toContain("a".repeat(32));
  });

  it("returns the shared error shape for unknown routes", async () => {
    const res = await exports.default.fetch(`${BASE}/nope`);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({
      error: { code: "not_found", message: "Not found.", retryable: false },
    });
  });

  it("refuses sync without a token", async () => {
    const res = await exports.default.fetch(`${BASE}/v1/workspaces/${uuidv7()}/sync`, {
      headers: { Upgrade: "websocket" },
    });
    expect(res.status).toBe(401);
  });

  it("hides workspaces the token doesn't cover", async () => {
    const s = await signIn();
    const res = await exports.default.fetch(`${BASE}/v1/workspaces/${uuidv7()}/snapshot`, {
      headers: { Authorization: `Bearer ${s.token}` },
    });
    expect(res.status).toBe(404);
  });

  it("rejects a tampered token", async () => {
    const s = await signIn();
    const res = await exports.default.fetch(`${BASE}/v1/workspaces/${s.workspaceId}/snapshot`, {
      headers: { Authorization: `Bearer ${s.token}x` },
    });
    expect(res.status).toBe(401);
  });
});

describe("today's allowance", () => {
  it("is read by a signed-in device, for its own workspace only", async () => {
    const s = await signIn();
    const read = (workspaceId: string, token?: string) =>
      exports.default.fetch(`${BASE}/v1/workspaces/${workspaceId}/allowance`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
    const res = await read(s.workspaceId, s.token);
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const body = (await res.json()) as {
      spentMicros: number;
      limitMicros: number;
      resetsAt: number;
    };
    expect(body.spentMicros).toBe(0);
    expect(body.limitMicros).toBeGreaterThan(0);
    // The end of the UTC day: after now, and no more than a day away.
    expect(body.resetsAt).toBeGreaterThan(Date.now());
    expect(body.resetsAt).toBeLessThanOrEqual(Date.now() + 24 * 60 * 60 * 1000);
    expect(body.resetsAt % (24 * 60 * 60 * 1000)).toBe(0);

    expect((await read(s.workspaceId)).status).toBe(401);
    expect((await read(uuidv7(), s.token)).status).toBe(404);
  });
});

describe("sync", () => {
  it("welcomes a new device and says it is caught up", async () => {
    const d = await Device.connect(await signIn());
    await d.hello();
    expect(d.received[0]).toMatchObject({ type: "welcome", epoch: 1, headSeq: 0 });
    expect(d.received[1]).toEqual({ type: "changes", changes: [], caughtUp: true });
    d.close();
  });

  it("orders a change, acks it and sends it to every device in the workspace", async () => {
    const a = await signIn();
    const b = await signIn({ workspaceId: a.workspaceId, userId: a.userId });
    const phone = await Device.connect(a);
    const laptop = await Device.connect(b);
    await phone.hello();
    await laptop.hello();
    const op = ops.createThread(a.deviceId);
    const [reply] = await phone.push(op);
    expect(reply).toEqual({ type: "ack", opId: op.opId, seq: 1 });
    const seen = await laptop.next((m) => m.type === "changes" && m.changes.length > 0);
    expect(seen.type === "changes" && seen.changes[0]?.op).toEqual(op);
    phone.close();
    laptop.close();
  });

  it("applies the same change once when it is sent twice", async () => {
    const s = await signIn();
    const d = await Device.connect(s);
    await d.hello();
    const op = ops.createThread(s.deviceId);
    const [first] = await d.push(op);
    d.received.length = 0;
    const [second] = await d.push(op);
    expect(second).toEqual(first);
    const snap = await (
      await exports.default.fetch(`${BASE}/v1/workspaces/${s.workspaceId}/snapshot`, {
        headers: { Authorization: `Bearer ${s.token}` },
      })
    ).json<{ seq: number; threads: unknown[] }>();
    expect(snap.seq).toBe(1);
    expect(snap.threads).toHaveLength(1);
    d.close();
  });

  it("refuses changes that claim to come from another device", async () => {
    const s = await signIn();
    const d = await Device.connect(s);
    await d.hello();
    const [reply] = await d.push(ops.createThread(uuidv7()));
    expect(reply).toMatchObject({ type: "reject", error: { code: "forbidden" } });
    d.close();
  });

  it("refuses pushes before hello", async () => {
    const s = await signIn();
    const d = await Device.connect(s);
    d.send({ type: "push", ops: [ops.createThread(s.deviceId)] });
    const m = await d.next((x) => x.type === "error");
    expect(m).toMatchObject({ error: { code: "bad_request" } });
    d.close();
  });

  it("tells old apps to update", async () => {
    const d = await Device.connect(await signIn());
    d.send({ type: "hello", protocol: PROTOCOL_VERSION + 1, lastSeq: 0, epoch: 1 });
    const m = await d.next((x) => x.type === "error");
    expect(m).toMatchObject({ error: { code: "unsupported_protocol", action: "update_app" } });
  });

  it("sends only the changes a returning device missed", async () => {
    const a = await signIn();
    const b = await signIn({ workspaceId: a.workspaceId, userId: a.userId });
    const writer = await Device.connect(a);
    await writer.hello();
    await writer.push(
      ops.createThread(a.deviceId),
      ops.createThread(a.deviceId),
      ops.createThread(a.deviceId),
    );
    const returning = await Device.connect(b);
    await returning.hello(1);
    expect(returning.changes().map((c) => c.seq)).toEqual([2, 3]);
    writer.close();
    returning.close();
  });

  it("asks a device from another epoch to start from a fresh copy", async () => {
    const d = await Device.connect(await signIn());
    await d.hello(0, 7);
    expect(d.received[0]).toMatchObject({ type: "reset", epoch: 1 });
    d.close();
  });

  it("asks a device that claims to be ahead of the server to start over", async () => {
    const d = await Device.connect(await signIn());
    await d.hello(50);
    expect(d.received[0]).toMatchObject({ type: "reset", reason: "unknown_position" });
    d.close();
  });

  it("answers keep-alive pings", async () => {
    const d = await Device.connect(await signIn());
    d.send({ type: "ping" });
    await expect(d.next((m) => m.type === "pong")).resolves.toEqual({ type: "pong" });
    d.close();
  });
});

describe("conversation rules", () => {
  it("keeps a message as a branch when the thread moved on first", async () => {
    const a = await signIn();
    const b = await signIn({ workspaceId: a.workspaceId, userId: a.userId });
    const phone = await Device.connect(a);
    const laptop = await Device.connect(b);
    await phone.hello();
    await laptop.hello();
    const threadId = uuidv7();
    await phone.push(ops.createThread(a.deviceId, threadId));
    const first = ops.append(a.deviceId, threadId, null, "from phone");
    const second = ops.append(b.deviceId, threadId, null, "from laptop");
    await phone.push(first);
    const [r] = await laptop.push(second);
    expect(r?.type).toBe("ack");
    const snap = await runInDurableObject(env.WORKSPACE.getByName(a.workspaceId), (_i, state) =>
      state.storage.sql
        .exec<{ head_message_id: string }>("SELECT head_message_id FROM threads")
        .one(),
    );
    expect(first.type === "message.append" && snap.head_message_id === first.message.id).toBe(true);
    // Its answer waits for a yes instead of starting on a stale thread.
    const secondId = second.type === "message.append" ? second.message.id : "";
    const [runReply] = await laptop.push(ops.startRun(b.deviceId, threadId, secondId));
    expect(runReply).toMatchObject({ type: "reject", error: { code: "conflict" } });
    phone.close();
    laptop.close();
  });

  it("lets deletion win and keeps a late message in Recovered", async () => {
    const s = await signIn();
    const d = await Device.connect(s);
    await d.hello();
    const threadId = uuidv7();
    await d.push(ops.createThread(s.deviceId, threadId), ops.deleteThread(s.deviceId, threadId));
    const [r] = await d.push(ops.append(s.deviceId, threadId, null, "late words"));
    expect(r).toMatchObject({ type: "reject", error: { code: "not_found" } });
    const recovered = await runInDurableObject(
      env.WORKSPACE.getByName(s.workspaceId),
      (_i, state) => state.storage.sql.exec("SELECT * FROM recovered").toArray(),
    );
    expect(recovered).toHaveLength(1);
    d.close();
  });

  it("rejects a reply to a message from another thread", async () => {
    const s = await signIn();
    const d = await Device.connect(s);
    await d.hello();
    const t1 = uuidv7();
    const t2 = uuidv7();
    const m1 = ops.append(s.deviceId, t1, null);
    await d.push(ops.createThread(s.deviceId, t1), ops.createThread(s.deviceId, t2), m1);
    const m1Id = m1.type === "message.append" ? m1.message.id : "";
    const [r] = await d.push(ops.append(s.deviceId, t2, m1Id));
    expect(r).toMatchObject({ type: "reject", error: { code: "not_found" } });
    d.close();
  });

  it("does not let a rejected change leave anything behind", async () => {
    const s = await signIn();
    const d = await Device.connect(s);
    await d.hello();
    const [r] = await d.push(ops.append(s.deviceId, uuidv7(), null));
    expect(r?.type).toBe("reject");
    const counts = await runInDurableObject(env.WORKSPACE.getByName(s.workspaceId), (_i, state) =>
      state.storage.sql
        .exec<{ ops: number; msgs: number }>(
          "SELECT (SELECT COUNT(*) FROM ops) AS ops, (SELECT COUNT(*) FROM messages) AS msgs",
        )
        .one(),
    );
    expect(counts).toEqual({ ops: 0, msgs: 0 });
    d.close();
  });
});

describe("HTTP fallback", () => {
  it("applies changes over POST with per-change results, idempotently", async () => {
    const s = await signIn();
    const good = ops.createThread(s.deviceId);
    const bad = ops.append(s.deviceId, uuidv7(), null);
    const post = () =>
      exports.default.fetch(`${BASE}/v1/workspaces/${s.workspaceId}/changes`, {
        method: "POST",
        headers: { Authorization: `Bearer ${s.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ ops: [good, bad] }),
      });
    const first = await (await post()).json();
    const second = await (await post()).json();
    expect(first).toEqual({
      results: [
        { opId: good.opId, ok: true, seq: 1 },
        { opId: bad.opId, ok: false, error: expect.objectContaining({ code: "not_found" }) },
      ],
    });
    expect((second as { results: unknown[] }).results[0]).toEqual({
      opId: good.opId,
      ok: true,
      seq: 1,
    });
  });

  it("rejects malformed bodies without echoing them", async () => {
    const s = await signIn();
    const res = await exports.default.fetch(`${BASE}/v1/workspaces/${s.workspaceId}/changes`, {
      method: "POST",
      headers: { Authorization: `Bearer ${s.token}` },
      body: JSON.stringify({ ops: [{ type: "thread.create" }] }),
    });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: { code: "bad_request" } });
  });
});
