/**
 * Model registry, shared by the server and both apps. Models are data, not code
 * (architecture §10). Steps 1 and 2 have only simulated models; real providers arrive with
 * Phase 1, each with its own price and capabilities.
 */
export interface ModelInfo {
  id: string;
  /** Name shown in the interface. */
  label: string;
  /** What it is best for, in words that don't repeat across models (brief A5). */
  bestFor: string;
  provider: "sim";
}

export const MODELS: readonly ModelInfo[] = [
  { id: "sim/echo", label: "Simulated", bestFor: "Repeats your message back", provider: "sim" },
  {
    id: "sim/fail-early",
    label: "Simulated, fails",
    bestFor: "Fails before writing anything",
    provider: "sim",
  },
  { id: "sim/cutoff", label: "Simulated, cut off", bestFor: "Stops midway", provider: "sim" },
  { id: "sim/stall", label: "Simulated, stalls", bestFor: "Goes silent", provider: "sim" },
];

export const DEFAULT_MODEL = "sim/echo";

const BY_ID = new Map(MODELS.map((m) => [m.id, m]));

export function isKnownModel(id: string): boolean {
  return BY_ID.has(id);
}

export function modelInfo(id: string): ModelInfo | undefined {
  return BY_ID.get(id);
}

/**
 * Micro-dollars as people read them: "$0.02", or "under $0.01" for small amounts. A cost we
 * counted ourselves, because the answer was stopped or cut off, reads "about $0.02".
 */
export function formatCost(micros: number, opts: { estimated?: boolean | undefined } = {}): string {
  if (micros <= 0) return "$0.00";
  if (micros < 10_000) return "under $0.01";
  const amount = `$${(micros / 1_000_000).toFixed(2)}`;
  return opts.estimated ? `about ${amount}` : amount;
}
