import {
  companyOf,
  isCompanyId,
  MAX_INPUT_TOKENS,
  MODELS,
  modelInfo,
  SIMULATED_MODEL,
} from "@prism/models";
import { SUPPORT_EMAIL } from "@prism/protocol";

/** What this deployment can answer with, and how much one person may spend. */
export interface AnswerPolicy {
  /** Models the apps list, best first. */
  readonly offered: readonly string[];
  /** Models an answer may start with: the ones offered, and simulated ones outside production. */
  accepts(modelId: string): boolean;
  /** What one workspace's answers may cost in a UTC day, in micro-dollars. */
  readonly dailyLimitMicros: number;
}

const DEFAULT_DAILY_LIMIT_MICROS = 1_000_000;

export interface PolicyEnv {
  ENVIRONMENT?: string;
  /** Companies whose keys the runner has, comma-separated. Set by the deploy. */
  AI_COMPANIES?: string;
  DAILY_LIMIT_MICROS?: string;
  /**
   * Simulated models to list where no company is set up, comma-separated, so that asking
   * several models at once can be tried without one. Never in production.
   */
  SIMULATED_MODELS?: string;
}

export function policyFrom(env: PolicyEnv): AnswerPolicy {
  const companies = new Set(
    (env.AI_COMPANIES ?? "")
      .split(",")
      .map((c) => c.trim())
      .filter(isCompanyId),
  );
  const real = MODELS.filter((m) => m.provider !== "sim" && companies.has(m.provider));
  const simulated = env.ENVIRONMENT !== "production";
  const listed = (env.SIMULATED_MODELS ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter((id) => modelInfo(id)?.provider === "sim");
  const standIns = listed.length > 0 ? listed : [SIMULATED_MODEL];
  const offered = real.length > 0 ? real.map((m) => m.id) : simulated ? standIns : [];
  const limit = Number(env.DAILY_LIMIT_MICROS || Number.NaN);
  return {
    offered,
    accepts: (id) =>
      offered.includes(id) || (simulated && modelInfo(id) !== undefined && companyOf(id) === null),
    dailyLimitMicros:
      Number.isFinite(limit) && limit >= 0 ? Math.floor(limit) : DEFAULT_DAILY_LIMIT_MICROS,
  };
}

/** Why an answer didn't start. The question is kept, and nothing is sent anywhere. */
export type Refusal =
  "blocked" | "model_unavailable" | "no_permission" | "too_long" | "daily_limit";

export function refusalMessage(why: Refusal, modelId: string): string {
  const model = modelInfo(modelId)?.label ?? "That model";
  const company = companyOf(modelId)?.name ?? "the company that runs it";
  switch (why) {
    case "blocked":
      return `This account can't ask for new answers. You can still read your threads. If you think this is a mistake, write to ${SUPPORT_EMAIL}.`;
    case "model_unavailable":
      return `${model} isn't available right now. Pick another model.`;
    case "no_permission":
      return `Your question wasn't sent, because you haven't allowed Prism to send messages to ${company}. Try again to see what is sent and choose.`;
    case "too_long":
      return `This thread is too long to send: the limit is about ${Math.round((MAX_INPUT_TOKENS * 0.75) / 1000)},000 words. Start a new thread with the part you need.`;
    case "daily_limit":
      // No amount: the apps show today's allowance as a share, and say when it starts again.
      return "You've used today's allowance. You can ask again after midnight UTC.";
  }
}
