import type { ModelInfo } from "@prism/models";
import { MAX_COMPARED } from "@prism/protocol";
import type { AnswerOptions } from "./answer-options";

/** The models the next message goes to: the chosen one, or every one chosen to answer at once. */
export function modelsToAsk(o: Pick<AnswerOptions, "modelId" | "compare">): readonly string[] {
  return o.compare.length > 1 ? o.compare : [o.modelId];
}

/**
 * What the list of models saves when "ask several at once" is pressed (`modelId` null) or one
 * model is ticked or unticked. Turning it on starts with the chosen model and the next one, so
 * there is something to compare at once. Fewer than two is not a comparison: it turns off, and
 * an empty list is what says so.
 */
export function toggleCompared(
  o: { models: readonly { id: string }[] | null; modelId: string; compare: readonly string[] },
  modelId: string | null,
): string[] {
  const offered = o.models?.map((m) => m.id) ?? [];
  if (modelId === null) {
    if (o.compare.length > 1) return [];
    const at = offered.indexOf(o.modelId);
    const next = offered[(at + 1) % offered.length];
    return next && next !== o.modelId ? [o.modelId, next] : [];
  }
  const next = o.compare.includes(modelId)
    ? o.compare.filter((id) => id !== modelId)
    : [...o.compare, modelId].slice(0, MAX_COMPARED);
  return next.length > 1 ? next : [];
}

/** The models the next message goes to, in the room the message box's chip has. */
export function chipLabel(models: readonly Pick<ModelInfo, "short">[]): string {
  if (models.length > 2) return `${models.length} models`;
  return models.map((m) => m.short).join(" + ");
}

/** The status pill's words while several models answer the same question. */
export function comparingLabel(p: { total: number; ended: number }): string {
  return p.ended === 0 ? `Asking ${p.total} models` : `${p.ended} of ${p.total} answered`;
}
