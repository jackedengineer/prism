import { uuidv7 } from "uuidv7";
import { describe, expect, it } from "vitest";
import {
  ClientMessage,
  ClientOp,
  ErrorBody,
  MessagePart,
  PROTOCOL_VERSION,
  RunEvent,
  ServerMessage,
  TelemetryBatch,
} from "./index";

const base = () => ({ opId: uuidv7(), deviceId: uuidv7(), at: Date.now() });

describe("ClientOp", () => {
  it("accepts a thread.create with a device-made id", () => {
    const op = { ...base(), type: "thread.create", threadId: uuidv7(), title: null };
    expect(ClientOp.parse(op)).toEqual(op);
  });

  it("rejects ids that are not UUIDv7", () => {
    const op = { ...base(), type: "thread.create", threadId: crypto.randomUUID(), title: null };
    expect(ClientOp.safeParse(op).success).toBe(false);
  });

  it("rejects unknown change types", () => {
    expect(
      ClientOp.safeParse({ ...base(), type: "thread.explode", threadId: uuidv7() }).success,
    ).toBe(false);
  });

  it("rejects a title longer than 200 characters", () => {
    const op = { ...base(), type: "thread.rename", threadId: uuidv7(), title: "x".repeat(201) };
    expect(ClientOp.safeParse(op).success).toBe(false);
  });

  it("rejects a blank title", () => {
    const op = { ...base(), type: "thread.rename", threadId: uuidv7(), title: "   " };
    expect(ClientOp.safeParse(op).success).toBe(false);
  });

  it("only lets clients append user messages", () => {
    const message = {
      id: uuidv7(),
      threadId: uuidv7(),
      parentId: null,
      role: "assistant",
      parts: [{ type: "text", text: "hi" }],
    };
    expect(ClientOp.safeParse({ ...base(), type: "message.append", message }).success).toBe(false);
  });

  it("requires at least one part in a user message", () => {
    const message = { id: uuidv7(), threadId: uuidv7(), parentId: null, role: "user", parts: [] };
    expect(ClientOp.safeParse({ ...base(), type: "message.append", message }).success).toBe(false);
  });

  it("accepts a run.start that names the prompt and answer ids", () => {
    const op = {
      ...base(),
      type: "run.start",
      runId: uuidv7(),
      threadId: uuidv7(),
      promptMessageId: uuidv7(),
      answerMessageId: uuidv7(),
      modelId: "sim/echo",
    };
    expect(ClientOp.safeParse(op).success).toBe(true);
  });
});

describe("MessagePart", () => {
  it("keeps parts of unknown types so older clients can show a fallback", () => {
    const part = { type: "hologram", data: 1 };
    expect(MessagePart.parse(part)).toEqual(part);
  });
});

describe("ClientMessage", () => {
  it("accepts hello with the current protocol version", () => {
    const hello = { type: "hello", protocol: PROTOCOL_VERSION, lastSeq: 0, epoch: 1 };
    expect(ClientMessage.parse(hello)).toEqual(hello);
  });

  it("caps a push at 100 changes", () => {
    const ops = Array.from({ length: 101 }, () => ({
      ...base(),
      type: "thread.delete",
      threadId: uuidv7(),
    }));
    expect(ClientMessage.safeParse({ type: "push", ops }).success).toBe(false);
  });
});

describe("ServerMessage", () => {
  it("accepts a reject carrying a displayable error", () => {
    const msg = {
      type: "reject",
      opId: uuidv7(),
      error: { code: "not_found", message: "That thread no longer exists.", retryable: false },
    };
    expect(ServerMessage.parse(msg)).toEqual(msg);
  });
});

describe("RunEvent", () => {
  it("accepts text with an offset", () => {
    expect(RunEvent.parse({ offset: 3, type: "text", text: "abc" })).toBeTruthy();
  });

  it("rejects a negative offset", () => {
    expect(RunEvent.safeParse({ offset: -1, type: "text", text: "abc" }).success).toBe(false);
  });
});

describe("ErrorBody", () => {
  it("allows an optional action", () => {
    const e = { code: "rate_limited", message: "Slow down.", retryable: true, action: "retry" };
    expect(ErrorBody.parse(e)).toEqual(e);
  });
});

describe("TelemetryBatch", () => {
  it("accepts the allowlisted timings from a known platform", () => {
    const ok = TelemetryBatch.safeParse({
      points: [
        { name: "echo_ms", value: 32, platform: "web" },
        { name: "cls", value: 0.02, platform: "web" },
      ],
    });
    expect(ok.success).toBe(true);
  });

  it("refuses anything else, so no content can ride along", () => {
    const bad = [
      { points: [{ name: "prompt", value: 1, platform: "web" }] },
      { points: [{ name: "echo_ms", value: 1, platform: "web", text: "hello" }] },
      { points: [{ name: "echo_ms", value: -1, platform: "web" }] },
      { points: [{ name: "echo_ms", value: Number.NaN, platform: "web" }] },
      { points: [{ name: "echo_ms", value: 1, platform: "fridge" }] },
      { points: [] },
      { points: [{ name: "echo_ms", value: 1, platform: "web" }], user: "x" },
      {
        points: Array.from({ length: 51 }, () => ({ name: "echo_ms", value: 1, platform: "web" })),
      },
    ];
    for (const b of bad) expect(TelemetryBatch.safeParse(b).success).toBe(false);
  });
});
