import { describe, expect, it } from "vitest";
import { type SentMessage, SentMessages } from "./sent";

const msg = (threadId: string, n: number): SentMessage => ({
  threadId,
  messageId: `m${n}`,
  runId: `r${n}`,
  text: `text ${n}`,
});

describe("SentMessages", () => {
  it("keeps what a thread was just sent, in order, until its read shows it", () => {
    const sent = new SentMessages();
    sent.add(msg("t1", 1));
    sent.add(msg("t1", 2));
    sent.add(msg("t2", 3));
    expect(sent.of("t1").map((m) => m.messageId)).toEqual(["m1", "m2"]);
    sent.settle("t1", new Set(["m1"]));
    expect(sent.of("t1").map((m) => m.messageId)).toEqual(["m2"]);
    expect(sent.of("t2")).toHaveLength(1);
  });

  it("takes a message back when saving it failed", () => {
    const sent = new SentMessages();
    sent.add(msg("t1", 1));
    sent.remove("t1", "m1");
    expect(sent.of("t1")).toEqual([]);
  });

  it("gives the same list until it changes, and tells listeners when it does", () => {
    const sent = new SentMessages();
    let calls = 0;
    const off = sent.subscribe(() => calls++);
    const before = sent.of("t1");
    expect(sent.of("t1")).toBe(before);
    sent.add(msg("t1", 1));
    expect(sent.of("t1")).not.toBe(before);
    const after = sent.of("t1");
    sent.settle("t1", new Set()); // nothing shown yet: no change
    expect(sent.of("t1")).toBe(after);
    expect(calls).toBe(1);
    off();
    sent.add(msg("t1", 2));
    expect(calls).toBe(1);
  });

  it("holds a bounded number per thread", () => {
    const sent = new SentMessages();
    for (let i = 0; i < 50; i++) sent.add(msg("t1", i));
    expect(sent.of("t1").length).toBeLessThanOrEqual(20);
    expect(sent.of("t1").at(-1)?.messageId).toBe("m49");
  });
});
