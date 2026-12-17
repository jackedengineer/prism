/**
 * Model registry. Step 1 has only simulated models; real providers arrive with Phase 1.
 * Models are data, not code (architecture decision 8).
 */
export interface ModelInfo {
  id: string;
  label: string;
  provider: "sim";
}

export const MODELS: readonly ModelInfo[] = [
  { id: "sim/echo", label: "Simulated: echo", provider: "sim" },
  { id: "sim/fail-early", label: "Simulated: fails before any text", provider: "sim" },
  { id: "sim/cutoff", label: "Simulated: stops midway", provider: "sim" },
  { id: "sim/stall", label: "Simulated: goes silent", provider: "sim" },
];

const BY_ID = new Map(MODELS.map((m) => [m.id, m]));

export function isKnownModel(id: string): boolean {
  return BY_ID.has(id);
}
