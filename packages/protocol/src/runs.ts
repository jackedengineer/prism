import { z } from "zod";

export const RunStatus = z.enum([
  "queued",
  "running",
  "done",
  "stopped",
  "interrupted",
  "failed",
  "blocked",
]);
export type RunStatus = z.infer<typeof RunStatus>;
export const TERMINAL_RUN_STATUSES: ReadonlySet<RunStatus> = new Set([
  "done",
  "stopped",
  "interrupted",
  "failed",
  "blocked",
]);

export const Usage = z.object({
  inputTokens: z.number().int().nonnegative(),
  outputTokens: z.number().int().nonnegative(),
  /** Whole micro-dollars, never decimals (§7). */
  costMicros: z.number().int().nonnegative(),
  /**
   * Counted by us from what arrived, because the provider couldn't report it: the answer was
   * stopped or cut off. Providers still charge for those words, so the cost is shown as "about".
   */
  estimated: z.boolean().optional(),
  /** The company's id for the model that answered, when it wasn't the one asked for. */
  servedBy: z.string().max(100).optional(),
});
export type Usage = z.infer<typeof Usage>;

const offset = z.number().int().nonnegative();

/** The same events for every provider (§17). `offset` is the event index, used to resume. */
export const RunEvent = z.discriminatedUnion("type", [
  z.object({ offset, type: z.literal("status"), status: RunStatus }),
  z.object({ offset, type: z.literal("text"), text: z.string() }),
  z.object({ offset, type: z.literal("reasoning"), text: z.string() }),
  z.object({ offset, type: z.literal("usage"), usage: Usage }),
  z.object({
    offset,
    type: z.literal("error"),
    message: z.string().max(500),
    retryable: z.boolean(),
  }),
  z.object({ offset, type: z.literal("done"), status: RunStatus }),
]);
export type RunEvent = z.infer<typeof RunEvent>;
