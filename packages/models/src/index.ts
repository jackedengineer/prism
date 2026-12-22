import { COMPANIES, type Company, type CompanyId } from "./companies";
import { costMicros } from "./costs";

export * from "./companies";
export * from "./costs";

/**
 * Model registry, shared by the server and both apps. Models are data, not code
 * (architecture §10).
 */
export interface ModelInfo {
  /** `company/model`. For a company's own models the second part is its API's model id. */
  id: string;
  /** Name shown in the interface. */
  label: string;
  /** One word for it where there is no room for the name: "Opus is thinking". */
  short: string;
  /** What it is best for, in words that don't repeat across models (brief A5). */
  bestFor: string;
  /** Who runs it. Simulated models run on our own server and send nothing anywhere. */
  provider: CompanyId | "sim";
}

/** The longest an answer may be, its thinking included. Longer ones stop and can be continued. */
export const MAX_OUTPUT_TOKENS = 16_000;
/** The longest thread we send, by our own estimate. Keeps the cost of one answer bounded. */
export const MAX_INPUT_TOKENS = 100_000;

export const MODELS: readonly ModelInfo[] = [
  {
    id: "anthropic/claude-opus-5-6",
    label: "Claude Opus 5.6",
    short: "Opus",
    bestFor: "Hard problems and long, careful work",
    provider: "anthropic",
  },
  {
    id: "anthropic/claude-sonnet-5-6",
    label: "Claude Sonnet 5.6",
    short: "Sonnet",
    bestFor: "Everyday questions, writing and code",
    provider: "anthropic",
  },
  {
    id: "anthropic/claude-haiku-5-5",
    label: "Claude Haiku 5.5",
    short: "Haiku",
    bestFor: "Quick answers and small rewrites",
    provider: "anthropic",
  },
  {
    id: "sim/echo",
    label: "Simulated",
    short: "Simulated",
    bestFor: "Repeats your message back",
    provider: "sim",
  },
  {
    id: "sim/fail-early",
    label: "Simulated, fails",
    short: "Simulated",
    bestFor: "Fails before writing anything",
    provider: "sim",
  },
  {
    id: "sim/cutoff",
    label: "Simulated, cut off",
    short: "Simulated",
    bestFor: "Stops midway",
    provider: "sim",
  },
  {
    id: "sim/stall",
    label: "Simulated, stalls",
    short: "Simulated",
    bestFor: "Goes silent",
    provider: "sim",
  },
];

/** What a person who hasn't chosen gets, where it is available. */
export const DEFAULT_MODEL = "anthropic/claude-opus-5-6";
/** Stands in where no company is set up: development, tests, and staging without keys. */
export const SIMULATED_MODEL = "sim/echo";

const BY_ID = new Map(MODELS.map((m) => [m.id, m]));

export function isKnownModel(id: string): boolean {
  return BY_ID.has(id);
}

export function modelInfo(id: string): ModelInfo | undefined {
  return BY_ID.get(id);
}

/** The company a model's messages go to, or null when they go nowhere. */
export function companyOf(modelId: string): Company | null {
  const provider = BY_ID.get(modelId)?.provider;
  return provider && provider !== "sim" ? COMPANIES[provider] : null;
}

/** The model id as the company's own API knows it. */
export function apiModelId(modelId: string): string {
  return modelId.slice(modelId.indexOf("/") + 1);
}

/** A question with some thread before it, and an answer of about 600 words with its thinking. */
const TYPICAL = { input: 2_000, output: 1_000, cacheRead: 0, cacheWrite: 0 };

/** What an ordinary answer costs, for choosing between models. */
export function typicalCostMicros(modelId: string): number {
  return costMicros(apiModelId(modelId), TYPICAL);
}

/**
 * Name for a company's own model id, for an answer another of its models wrote:
 * "claude-opus-5-5" reads "Claude Opus 5.5".
 */
export function apiModelLabel(apiModel: string): string {
  const parts = apiModel.split("-");
  const words = parts.filter((p) => !/^\d+$/.test(p));
  const version = parts.filter((p) => /^\d+$/.test(p)).join(".");
  return [...words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)), version]
    .filter(Boolean)
    .join(" ");
}

/** The most one answer can cost: the whole prompt written to cache, and the longest answer. */
export function maxCostMicros(modelId: string, inputTokens: number): number {
  return costMicros(apiModelId(modelId), {
    input: 0,
    output: MAX_OUTPUT_TOKENS,
    cacheRead: 0,
    cacheWrite: inputTokens,
  });
}
