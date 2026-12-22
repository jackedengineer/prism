import { BufferedReporter, keepBreadcrumb, scrubEvent } from "@prism/observability";

export { BufferedReporter, keepBreadcrumb, scrubEvent };

export interface SentrySettings {
  dsn: string;
  environment: string;
  release?: string | undefined;
}

/** Loads Sentry and sends what was buffered. Errors only: no tracing, replays or profiling. */
export async function startSentry(settings: SentrySettings, reporter: BufferedReporter) {
  const Sentry = await import("@sentry/browser");
  Sentry.init({
    dsn: settings.dsn,
    environment: settings.environment,
    ...(settings.release ? { release: settings.release } : {}),
    // Same as the API (apps/api/src/telemetry.ts); scrubEvent below is the safety net.
    dataCollection: {
      userInfo: false,
      httpBodies: [],
      httpHeaders: false,
      cookies: false,
      urlQueryParams: false,
    },
    tracesSampleRate: 0,
    beforeSend: scrubEvent,
    beforeBreadcrumb: (b) => (keepBreadcrumb(b) ? b : null),
  });
  reporter.attach({
    capture(err, context = {}) {
      const tags: Record<string, string> = {};
      for (const k of ["event", "service", "code", "status"]) {
        const v = context[k];
        if (typeof v === "string") tags[k] = v;
      }
      Sentry.captureException(err, { tags, extra: context });
    },
  });
}
