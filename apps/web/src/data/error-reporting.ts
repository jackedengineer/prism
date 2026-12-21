import { type ErrorReporter, type Fields, redact } from "@prism/observability";
import type { Breadcrumb, ErrorEvent } from "@sentry/browser";

/** Errors kept while Sentry loads; a crash loop must not hold memory. */
const MAX_BUFFERED = 20;

/**
 * Takes errors from the start and sends them once Sentry has loaded (it loads after the first
 * screen, so it never slows start-up). Without a DSN nothing is ever attached or sent.
 */
export class BufferedReporter implements ErrorReporter {
  private buffer: [unknown, Fields | undefined][] = [];
  private target: ErrorReporter | null = null;

  capture(err: unknown, context?: Fields): void {
    if (this.target) {
      this.target.capture(err, context);
      return;
    }
    if (this.buffer.length < MAX_BUFFERED) this.buffer.push([err, context]);
  }

  attach(target: ErrorReporter): void {
    this.target = target;
    for (const [err, context] of this.buffer.splice(0)) target.capture(err, context);
  }
}

/**
 * Nothing anyone wrote and no credential leaves the browser (CONSTRAINTS.md): no request
 * bodies, headers, cookies, query strings or user details; extra fields go through the same
 * redaction as logs; long error messages are cut.
 */
export function scrubEvent(event: ErrorEvent): ErrorEvent {
  if (event.request) {
    const url = event.request.url?.split("?")[0];
    event.request = url ? { url } : {};
  }
  delete event.user;
  if (event.extra) event.extra = redact(event.extra) as Record<string, unknown>;
  for (const ex of event.exception?.values ?? []) {
    if (ex.value) ex.value = redact(ex.value) as string;
  }
  return event;
}

/** Navigation and network breadcrumbs carry ids only; console output and clicks may not. */
export function keepBreadcrumb(b: Pick<Breadcrumb, "category">): boolean {
  const c = b.category ?? "";
  return c !== "console" && !c.startsWith("ui.");
}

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
