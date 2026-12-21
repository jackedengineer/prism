import type { ErrorEvent } from "@sentry/browser";
import { describe, expect, it } from "vitest";
import { BufferedReporter, keepBreadcrumb, scrubEvent } from "./error-reporting";

describe("scrubEvent", () => {
  it("removes request bodies, headers, cookies, query strings and the user", () => {
    const event = {
      type: undefined,
      request: {
        url: "https://app.prism.dev/t/abc?q=secret",
        data: "my message",
        headers: { Authorization: "Bearer x" },
        cookies: { a: "b" },
        query_string: "q=secret",
      },
      user: { id: "u1", ip_address: "1.2.3.4" },
      extra: { text: "what I wrote", threadId: "t1" },
    } as ErrorEvent;
    const out = scrubEvent(event);
    expect(out.request).toEqual({ url: "https://app.prism.dev/t/abc" });
    expect(out.user).toBeUndefined();
    expect(out.extra).toEqual({ text: "[redacted]", threadId: "t1" });
  });

  it("shortens very long error messages, which could quote what someone wrote", () => {
    const long = "x".repeat(2000);
    const event = {
      type: undefined,
      exception: { values: [{ type: "Error", value: long }] },
    } as ErrorEvent;
    const value = scrubEvent(event).exception?.values?.[0]?.value ?? "";
    expect(value.length).toBeLessThan(600);
  });
});

describe("keepBreadcrumb", () => {
  it("keeps navigation and network calls, and drops console output and clicks", () => {
    expect(keepBreadcrumb({ category: "navigation" })).toBe(true);
    expect(keepBreadcrumb({ category: "fetch" })).toBe(true);
    expect(keepBreadcrumb({ category: "console" })).toBe(false);
    expect(keepBreadcrumb({ category: "ui.click" })).toBe(false);
    expect(keepBreadcrumb({ category: "ui.input" })).toBe(false);
  });
});

describe("BufferedReporter", () => {
  it("holds errors until reporting starts, then sends them in order", () => {
    const reporter = new BufferedReporter();
    reporter.capture(new Error("early"), { event: "a" });
    const sent: unknown[] = [];
    reporter.attach({ capture: (err) => sent.push((err as Error).message) });
    reporter.capture(new Error("late"));
    expect(sent).toEqual(["early", "late"]);
  });

  it("keeps only the first few errors while waiting", () => {
    const reporter = new BufferedReporter();
    for (let i = 0; i < 100; i++) reporter.capture(new Error(String(i)));
    const sent: unknown[] = [];
    reporter.attach({ capture: (err) => sent.push(err) });
    expect(sent).toHaveLength(20);
  });
});
