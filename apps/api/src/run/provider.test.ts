import { createLogger, memorySink } from "@prism/observability";
import { describe, expect, it } from "vitest";
import { ProviderError } from "./provider";

// A provider's own error text can quote the prompt. None of it may reach logs or Sentry.
const PROMPT = "my secret merger plan";

describe("provider errors", () => {
  it("never carry the provider's own words, only a kind we name", () => {
    const err = new ProviderError("bad_request", {
      status: 400,
      code: `prompt "${PROMPT}" is too long`,
    });
    expect(err.message).not.toContain(PROMPT);
    expect(err.code).toBeUndefined();
    expect(err.status).toBe(400);
    expect(err.retryable).toBe(false);
  });

  it("keep a short provider code and log no prompt text", () => {
    const sink = memorySink();
    const log = createLogger({ service: "run", sink });
    const err = new ProviderError("overloaded", { status: 529, code: "overloaded_error" });
    log.warn("run.provider_error", { err });
    const line = JSON.stringify(sink.lines);
    expect(line).toContain("overloaded_error");
    expect(line).not.toContain(PROMPT);
    expect(err.retryable).toBe(true);
  });

  it("ignore a status that isn't an HTTP status", () => {
    expect(new ProviderError("unknown", { status: 1e9 }).status).toBeUndefined();
  });
});
