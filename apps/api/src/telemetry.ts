import {
  consoleSink,
  createLogger,
  type Level,
  type Logger,
  type Metrics,
  noopMetrics,
} from "@prism/observability";
import type { AppEnv } from "./env";

const LEVELS = new Set<Level>(["debug", "info", "warn", "error"]);

export function makeLogger(env: AppEnv, service: string): Logger {
  const level = LEVELS.has(env.LOG_LEVEL as Level) ? (env.LOG_LEVEL as Level) : "info";
  return createLogger({ service, sink: consoleSink, level }).child({ env: env.ENVIRONMENT });
}

/**
 * Workers Analytics Engine: one row per data point. blob1 is the metric name, blob2..n the
 * labels in sorted key order, double1..n the values in sorted key order. Queried with SQL.
 */
export function makeMetrics(env: AppEnv): Metrics {
  const dataset = env.METRICS;
  if (!dataset) return noopMetrics;
  return {
    record(name, labels, values = {}) {
      try {
        const labelKeys = Object.keys(labels).sort();
        const valueKeys = Object.keys(values).sort();
        dataset.writeDataPoint({
          indexes: [name],
          blobs: [name, ...labelKeys.map((k) => `${k}=${labels[k]}`)],
          doubles: valueKeys.map((k) => values[k] ?? 0),
        });
      } catch {
        // Metrics must never break a request.
      }
    },
  };
}
