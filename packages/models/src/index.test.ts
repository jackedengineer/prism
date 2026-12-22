import { describe, expect, it } from "vitest";
import {
  apiModelId,
  apiModelLabel,
  COMPANIES,
  companyOf,
  costMicros,
  DEFAULT_MODEL,
  estimateTokens,
  formatCost,
  isKnownModel,
  MODELS,
  maxCostMicros,
  modelInfo,
} from "./index";

const tokens = (over: Partial<Parameters<typeof costMicros>[1]> = {}) => ({
  input: 0,
  output: 0,
  cacheRead: 0,
  cacheWrite: 0,
  ...over,
});

describe("models", () => {
  it("knows its default model, and it is a real one", () => {
    expect(isKnownModel(DEFAULT_MODEL)).toBe(true);
    expect(modelInfo(DEFAULT_MODEL)?.provider).toBe("anthropic");
  });

  it("describes each model differently", () => {
    expect(new Set(MODELS.map((m) => m.bestFor)).size).toBe(MODELS.length);
  });

  it("names the company a model's messages go to; simulated models send nothing anywhere", () => {
    expect(companyOf("anthropic/claude-sonnet-5-6")?.name).toBe("Anthropic");
    expect(companyOf("sim/echo")).toBeNull();
    expect(companyOf("nobody/nothing")).toBeNull();
  });

  it("dates every company's permission wording and links to its terms", () => {
    for (const c of Object.values(COMPANIES)) {
      expect(c.consentVersion).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(c.termsUrl).toMatch(/^https:\/\//);
    }
  });
});

describe("costs", () => {
  it("prices input, output and both kinds of cached input at the model's own rates", () => {
    const opus = "claude-opus-5-6";
    expect(costMicros(opus, tokens({ input: 1_000 }))).toBe(4_000);
    expect(costMicros(opus, tokens({ output: 1_000 }))).toBe(20_000);
    expect(costMicros(opus, tokens({ cacheRead: 1_000 }))).toBe(200);
    expect(costMicros(opus, tokens({ cacheWrite: 1_000 }))).toBe(5_000);
  });

  it("charges Haiku's higher price only once the whole prompt, cached part included, passes 100K", () => {
    const haiku = "claude-haiku-5-5";
    expect(costMicros(haiku, tokens({ input: 100_000, output: 1_000 }))).toBe(10_500);
    expect(costMicros(haiku, tokens({ input: 1, cacheRead: 100_000, output: 1_000 }))).toBe(7_501);
  });

  it("gives whole micro-dollars, rounded up so small answers are never free", () => {
    expect(costMicros("claude-haiku-5-5", tokens({ input: 1 }))).toBe(1);
  });

  it("knows the price of every model Anthropic may fall back to", () => {
    for (const id of [
      "claude-opus-5-5",
      "claude-opus-5",
      "claude-opus-4-8",
      "claude-sonnet-5-5",
      "claude-sonnet-5",
    ])
      expect(costMicros(id, tokens({ output: 1_000 }))).toBeGreaterThan(0);
  });

  it("prices a model it doesn't know at the dearest rate, never at zero", () => {
    expect(costMicros("claude-from-the-future", tokens({ output: 1_000 }))).toBe(25_000);
  });

  it("works out the most an answer can cost: the prompt written to cache plus the full output", () => {
    // 1,000 tokens at $5 per million and 16,000 at $20 per million.
    expect(maxCostMicros("anthropic/claude-opus-5-6", 1_000)).toBe(5_000 + 320_000);
    expect(maxCostMicros("sim/echo", 1_000)).toBe(1_000 + 4 * 16_000);
  });

  it("estimates tokens from bytes, so Hindi isn't counted as if it were English", () => {
    expect(estimateTokens("")).toBe(0);
    expect(estimateTokens("abc")).toBe(1);
    expect(estimateTokens("नमस्ते")).toBe(6);
  });
});

describe("formatCost", () => {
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

describe("naming the model that answered", () => {
  it("reads like the names people know", () => {
    expect(apiModelLabel("claude-opus-5-5")).toBe("Claude Opus 5.5");
    expect(apiModelLabel("claude-sonnet-5")).toBe("Claude Sonnet 5");
    for (const m of MODELS.filter((x) => x.provider !== "sim"))
      expect(apiModelLabel(apiModelId(m.id))).toBe(m.label);
  });
});

it("gives every model one short word for tight places", () => {
  for (const m of MODELS) {
    expect(m.short, m.id).toMatch(/^\S+$/);
    expect(m.label, m.id).toContain(m.short);
  }
});
