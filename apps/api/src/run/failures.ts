import { companyOf, modelInfo } from "@prism/models";
import type { ProviderErrorKind } from "./provider";

/** Failures that won't fix themselves: our key, our account or our request is wrong. */
export const NEEDS_US: ReadonlySet<ProviderErrorKind> = new Set([
  "not_set_up",
  "bad_request",
  "unknown",
]);

/** What a person reads when an answer never began, or was declined. */
export function failureMessage(kind: ProviderErrorKind, modelId: string): string {
  const model = modelInfo(modelId)?.label ?? "The model";
  const company = companyOf(modelId)?.name ?? "The model's company";
  switch (kind) {
    case "refused":
      return `${model} declined to answer this. Try rewording it, or pick another model.`;
    case "overloaded":
      return `${company} is very busy right now. Try again in a minute, or pick another model.`;
    case "rate_limited":
      return `Too many questions are going to ${company} right now. Try again in a minute.`;
    case "not_set_up":
      return `Prism can't reach ${company} right now. The problem is on our side, so try again later.`;
    case "cut_off":
      return `${model} stopped before it wrote anything. Try again or pick another model.`;
    default:
      return `${model} couldn't answer. Try again or pick another model.`;
  }
}
