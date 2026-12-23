import { describe, expect, it } from "vitest";
import { threadGroup, threadWhen } from "./when";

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

describe("which group a thread is listed under", () => {
  it("is Today from midnight, whatever the hour", () => {
    expect(threadGroup(at("2026-12-22T00:00:00"), now)).toBe("Today");
    expect(threadGroup(at("2026-12-22T15:29:00"), now)).toBe("Today");
  });

  it("is Yesterday for the day before, even a minute before midnight", () => {
    expect(threadGroup(at("2026-12-21T23:59:00"), now)).toBe("Yesterday");
    expect(threadGroup(at("2026-12-21T00:00:00"), now)).toBe("Yesterday");
  });

  it("counts days on the calendar, not in hours", () => {
    expect(threadGroup(at("2026-12-20T23:00:00"), now)).toBe("Previous 7 days");
    expect(threadGroup(at("2026-12-15T00:01:00"), now)).toBe("Previous 7 days");
    expect(threadGroup(at("2026-12-14T23:59:00"), now)).toBe("Previous 30 days");
    expect(threadGroup(at("2026-11-22T09:00:00"), now)).toBe("Previous 30 days");
    expect(threadGroup(at("2026-11-21T09:00:00"), now)).toBe("Older");
  });

  it("is Today for a time ahead of this device's clock", () => {
    expect(threadGroup(at("2026-12-23T01:00:00"), now)).toBe("Today");
  });

  it("is right across a clock change", () => {
    // Clocks go back on 25 October 2026 in most of Europe: that day is 25 hours long.
    expect(threadGroup(at("2026-10-25T00:30:00"), at("2026-10-26T00:30:00"))).toBe("Yesterday");
  });
});
