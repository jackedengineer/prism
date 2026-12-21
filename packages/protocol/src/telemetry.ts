import { z } from "zod";

/**
 * Client timings the app may report (architecture §12). A closed list of names and numbers
 * only: the schema is strict, so no text, id or content can travel in a report.
 */
export const TELEMETRY_METRICS = [
  "echo_ms", // send pressed → your message on screen
  "first_text_ms", // send pressed → first words of the answer
  "app_start_ms", // navigation start → composer ready
  "lcp_ms",
  "inp_ms",
  "cls",
] as const;
export const TelemetryMetric = z.enum(TELEMETRY_METRICS);
export type TelemetryMetric = z.infer<typeof TelemetryMetric>;

export const TelemetryPlatform = z.enum(["web", "ios", "android"]);
export type TelemetryPlatform = z.infer<typeof TelemetryPlatform>;

export const MAX_TELEMETRY_POINTS = 50;

export const TelemetryPoint = z
  .object({
    name: TelemetryMetric,
    /** Milliseconds, or a unitless score for `cls`. Ten minutes is far beyond anything real. */
    value: z.number().finite().min(0).max(600_000),
    platform: TelemetryPlatform,
  })
  .strict();
export type TelemetryPoint = z.infer<typeof TelemetryPoint>;

export const TelemetryBatch = z
  .object({ points: z.array(TelemetryPoint).min(1).max(MAX_TELEMETRY_POINTS) })
  .strict();
export type TelemetryBatch = z.infer<typeof TelemetryBatch>;
