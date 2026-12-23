import { describe, expect, it } from "vitest";
import { allowanceView } from "./allowance";

const RESETS = Date.UTC(2026, 11, 24); // midnight UTC, the end of 23 December
const NOW = Date.UTC(2026, 11, 23, 10, 15);
const where = { locale: "en-GB", timeZone: "Asia/Kolkata" };
const read = (spentMicros: number, limitMicros = 1_000_000, now = NOW) =>
  allowanceView({ spentMicros, limitMicros, resetsAt: RESETS }, now, where);

describe("today's allowance, as it is shown", () => {
  it("is a share of the day's allowance, never an amount of money", () => {
    const v = read(420_000);
    expect(v.state).toBe("ok");
    expect(v.percent).toBe(42);
    expect(v.figure).toBe("42% used");
    expect(v.sentence).toBe("Resets at 05:30.");
    expect(v.note).toBeNull();
    for (const spent of [0, 4_000, 420_000, 850_000, 1_000_000, 1_320_000]) {
      const all = Object.values(read(spent)).join(" ");
      expect(all).not.toContain("$");
    }
  });

  it("says when the day starts again in this device's own time", () => {
    const utc = allowanceView({ spentMicros: 0, limitMicros: 1, resetsAt: RESETS }, NOW, {
      locale: "en-GB",
      timeZone: "UTC",
    });
    expect(utc.sentence).toBe("Resets at 00:00.");
  });

  it("never says nothing is used once something is, or everything before it is", () => {
    expect(read(0).figure).toBe("0% used");
    expect(read(4_000).figure).toBe("1% used");
    expect(read(996_000).figure).toBe("99% used");
    expect(read(996_000).state).toBe("near");
  });

  it("says what is left once four fifths are used", () => {
    expect(read(799_999).state).toBe("ok");
    const v = read(850_000);
    expect(v.state).toBe("near");
    expect(v.note).toBe("15% of today’s allowance left.");
    expect(read(996_000).note).toBe("1% of today’s allowance left.");
  });

  it("says it is used up, and when to come back, at the limit and past it", () => {
    for (const spent of [1_000_000, 1_320_000]) {
      const v = read(spent);
      expect(v.state).toBe("out");
      expect(v.percent).toBe(100);
      expect(v.figure).toBe("100% used");
      expect(v.note).toBe("You’ve used today’s allowance. You can ask again at 05:30.");
      expect(v.sentence).toBe("You can ask again at 05:30.");
    }
  });

  it("is a new day once the old one has ended, even before it is read again", () => {
    const v = read(1_000_000, 1_000_000, RESETS + 60_000);
    expect(v.state).toBe("ok");
    expect(v.figure).toBe("0% used");
    expect(v.sentence).toBe("Resets at 05:30.");
  });

  it("is used up when no answers are allowed at all", () => {
    expect(read(0, 0)).toMatchObject({ state: "out", percent: 100 });
  });
});
