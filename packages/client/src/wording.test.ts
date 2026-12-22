import { describe, expect, it } from "vitest";
import { answerNotice, describeSync } from "./wording";

describe("describeSync", () => {
  it("counts messages, not the changes behind them", () => {
    expect(describeSync("offline", { messages: 1, other: 3 })).toBe(
      "Offline. 1 message waiting to send.",
    );
    expect(describeSync("offline", { messages: 2, other: 0 })).toBe(
      "Offline. 2 messages waiting to send.",
    );
  });

  it("mentions other changes only when no message is waiting", () => {
    expect(describeSync("offline", { messages: 0, other: 2 })).toBe(
      "Offline. Changes waiting to send.",
    );
    expect(describeSync("live", { messages: 0, other: 0 })).toBe("Up to date");
    expect(describeSync("live", { messages: 0, other: 1 })).toBe("Saving changes");
    expect(describeSync("connecting", { messages: 1, other: 0 })).toBe(
      "Connecting. 1 message waiting to send.",
    );
  });
});

describe("answerNotice", () => {
  it("offers Continue first for an answer that stopped early with text", () => {
    expect(answerNotice({ status: "interrupted", error: null }, true, true)).toEqual({
      message: "This answer stopped early.",
      actions: ["continue", "retry"],
    });
  });

  it("offers only Try again when there is nothing to continue", () => {
    expect(answerNotice({ status: "interrupted", error: null }, false, true)?.actions).toEqual([
      "retry",
    ]);
  });

  it("offers nothing away from the open end", () => {
    expect(answerNotice({ status: "stopped", error: null }, true, false)?.actions).toEqual([]);
  });

  it("says why an answer was declined, and lets another model try", () => {
    const declined = { status: "blocked" as const, error: "Claude declined to answer this." };
    expect(answerNotice(declined, false, true)).toEqual({
      message: "Claude declined to answer this.",
      actions: ["retry"],
    });
  });

  it("explains a later try that wrote nothing beside the earlier answer it left on screen", () => {
    const limit = { status: "failed" as const, error: "You've used today's $1.00 of answers." };
    expect(
      answerNotice({ status: "interrupted", error: null, lastTry: limit }, true, true),
    ).toEqual({ message: "You've used today's $1.00 of answers.", actions: ["continue", "retry"] });
    const stopped = { status: "stopped" as const, error: null };
    expect(answerNotice({ status: "stopped", error: null, lastTry: stopped }, true, true)).toEqual({
      message: "You stopped the new answer before it began. This is the earlier one.",
      actions: ["retry"],
    });
  });

  it("shows the server's message for a failure, which never quotes the provider", () => {
    expect(answerNotice({ status: "failed", error: "Out of credit." }, false, true)?.message).toBe(
      "Out of credit.",
    );
  });

  it("says nothing for a working or finished answer", () => {
    expect(answerNotice({ status: "running", error: null }, true, true)).toBeNull();
    expect(answerNotice({ status: "done", error: null }, true, true)).toBeNull();
  });

  it("says how to restart sync on each platform", () => {
    expect(describeSync("stopped", { messages: 0, other: 0 }, "Reopen Prism to try again.")).toBe(
      "Sync stopped. Reopen Prism to try again.",
    );
  });
});
