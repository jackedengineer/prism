import { describe, expect, it } from "vitest";
import { threadWhen } from "./when";

const at = (iso: string) => new Date(iso).getTime();
const now = at("2026-12-22T15:30:00");

describe("when a thread was last active, in a list row", () => {
  it("is the time, for today", () => {
    expect(threadWhen(at("2026-12-22T09:05:00"), now, "en-GB")).toBe("09:05");
  });

  it("is the day and month, for earlier this year", () => {
    expect(threadWhen(at("2026-12-21T23:59:00"), now, "en-GB")).toBe("21 Dec");
    expect(threadWhen(at("2026-01-03T10:00:00"), now, "en-GB")).toBe("3 Jan");
  });

  it("adds the year, for earlier years", () => {
    expect(threadWhen(at("2025-11-30T10:00:00"), now, "en-GB")).toBe("30 Nov 2025");
  });

  it("follows the reader's own way of writing dates", () => {
    expect(threadWhen(at("2026-12-21T10:00:00"), now, "en-US")).toBe("Dec 21");
  });
});
