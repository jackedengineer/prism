import { describe, expect, it } from "vitest";
import { DEFAULT_MODEL, formatCost, isKnownModel, MODELS } from "./index";

describe("models", () => {
  it("knows its default model", () => {
    expect(isKnownModel(DEFAULT_MODEL)).toBe(true);
  });

  it("describes each model differently", () => {
    expect(new Set(MODELS.map((m) => m.bestFor)).size).toBe(MODELS.length);
  });

  it("formats costs the way the brief writes them", () => {
    expect(formatCost(0)).toBe("$0.00");
    expect(formatCost(4_000)).toBe("under $0.01");
    expect(formatCost(20_000)).toBe("$0.02");
    expect(formatCost(1_234_567)).toBe("$1.23");
  });

  it("says 'about' when the cost was counted by us after a stop", () => {
    expect(formatCost(23_000, { estimated: true })).toBe("about $0.02");
    expect(formatCost(2_500, { estimated: true })).toBe("under $0.01");
  });
});
