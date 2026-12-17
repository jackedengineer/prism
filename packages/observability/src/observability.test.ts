import { describe, expect, it } from "vitest";
import {
  createLogger,
  formatTraceparent,
  memorySink,
  newTraceContext,
  parseTraceparent,
  redact,
} from "./index";

describe("logger", () => {
  it("writes one JSON object per event with service, level and event name", () => {
    const sink = memorySink();
    const log = createLogger({ service: "api", sink, now: () => 1000 });
    log.info("sync.applied", { seq: 4, durationMs: 2 });
    expect(sink.lines).toEqual([
      { ts: 1000, level: "info", service: "api", event: "sync.applied", seq: 4, durationMs: 2 },
    ]);
  });

  it("carries context fields from child loggers onto every line", () => {
    const sink = memorySink();
    const log = createLogger({ service: "api", sink, now: () => 0 }).child({
      traceId: "t1",
      entryPoint: "socket",
    });
    log.warn("sync.rejected", { code: "not_found" });
    expect(sink.lines[0]).toMatchObject({ traceId: "t1", entryPoint: "socket", code: "not_found" });
  });

  it("drops lines below the configured level", () => {
    const sink = memorySink();
    const log = createLogger({ service: "api", sink, level: "info" });
    log.debug("noisy");
    expect(sink.lines).toHaveLength(0);
  });

  it("serialises errors into name, message and stack instead of [object Object]", () => {
    const sink = memorySink();
    const log = createLogger({ service: "api", sink });
    log.error("run.crashed", { err: new TypeError("boom") });
    expect(sink.lines[0]?.err).toMatchObject({ name: "TypeError", message: "boom" });
  });

  it("never writes message content or credentials, even when passed by mistake", () => {
    const sink = memorySink();
    const log = createLogger({ service: "api", sink });
    log.info("oops", {
      text: "my secret plan",
      parts: [{ type: "text", text: "x" }],
      authorization: "Bearer abc",
      nested: { token: "abc", apiKey: "k", title: "Thread title" },
    });
    const line = JSON.stringify(sink.lines[0]);
    expect(line).not.toContain("my secret plan");
    expect(line).not.toContain("abc");
    expect(line).not.toContain("Thread title");
    expect(line).not.toContain('"k"');
  });
});

describe("error reporting", () => {
  it("sends error lines with an exception to the reporter, with redacted context", () => {
    const captured: { err: unknown; context: unknown }[] = [];
    const log = createLogger({
      service: "api",
      sink: memorySink(),
      reporter: { capture: (err, context) => captured.push({ err, context }) },
    });
    const err = new Error("boom");
    log.error("run.crashed", { err, runId: "r1", text: "private" });
    log.warn("run.slow", { err });
    expect(captured).toHaveLength(1);
    expect(captured[0]?.err).toBe(err);
    expect(captured[0]?.context).toEqual({
      event: "run.crashed",
      service: "api",
      runId: "r1",
      text: "[redacted]",
    });
  });
});

describe("redact", () => {
  it("keeps safe scalar fields untouched", () => {
    expect(redact({ seq: 1, code: "x", ok: true })).toEqual({ seq: 1, code: "x", ok: true });
  });

  it("cuts very long strings so a stray payload can't flood the logs", () => {
    const out = redact({ note: "a".repeat(5000) }) as { note: string };
    expect(out.note.length).toBeLessThanOrEqual(520);
  });
});

describe("trace context", () => {
  it("round-trips a W3C traceparent header", () => {
    const ctx = newTraceContext();
    expect(parseTraceparent(formatTraceparent(ctx))).toEqual(ctx);
  });

  it("rejects malformed headers", () => {
    expect(parseTraceparent("garbage")).toBeNull();
    expect(parseTraceparent(`00-${"0".repeat(32)}-${"1".repeat(16)}-01`)).toBeNull();
  });

  it("makes 32 and 16 hex character ids", () => {
    const ctx = newTraceContext();
    expect(ctx.traceId).toMatch(/^[0-9a-f]{32}$/);
    expect(ctx.spanId).toMatch(/^[0-9a-f]{16}$/);
  });
});
