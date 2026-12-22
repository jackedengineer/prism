import {
  consoleSink,
  createLogger,
  type ErrorReporter,
  type Level,
  type Logger,
  type Metrics,
  noopMetrics,
} from "@prism/observability";
import * as Sentry from "@sentry/cloudflare";
import type { AppEnv } from "./env";

const LEVELS = new Set<Level>(["debug", "info", "warn", "error"]);

export function makeLogger(env: AppEnv, service: string): Logger {
  const level = LEVELS.has(env.LOG_LEVEL as Level) ? (env.LOG_LEVEL as Level) : "info";
  return createLogger({ service, sink: consoleSink, level, reporter: sentryReporter }).child({
    env: env.ENVIRONMENT,
  });
}

/** Sends to Sentry when the Worker was started with a DSN; otherwise does nothing. */
const sentryReporter: ErrorReporter = {
  capture(err, context = {}) {
    const tags: Record<string, string> = {};
    for (const k of ["event", "service", "route", "model", "status", "code"]) {
      const v = context[k];
      if (typeof v === "string") tags[k] = v;
    }
    Sentry.captureException(err, {
      tags,
      extra: context,
      // Sentry groups errors that look alike. `issue` keeps those that each need an answer apart.
      ...(typeof context.issue === "string"
        ? { fingerprint: [String(context.event), context.issue] }
        : {}),
    });
  },
};

/**
 * Sentry options. Errors only: tracing stays in Workers observability. No bodies, user
 * details, headers, cookies or query strings leave the Worker (CONSTRAINTS.md).
 */
export function sentryOptions(env: AppEnv) {
  return {
    dsn: env.SENTRY_DSN,
    enabled: Boolean(env.SENTRY_DSN),
    environment: env.ENVIRONMENT,
    ...(env.SENTRY_RELEASE ? { release: env.SENTRY_RELEASE } : {}),
    tracesSampleRate: 0,
    dataCollection: {
      userInfo: false,
      httpBodies: [],
      httpHeaders: false,
      cookies: false,
      urlQueryParams: false,
    },
  };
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
