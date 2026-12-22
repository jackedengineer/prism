import type { ErrorReporter } from "./errors";
import type { Fields } from "./logger";
import { redact } from "./redact";

/** The parts of a Sentry event that can carry what people wrote (browser and React Native). */
export interface ScrubbableEvent {
  request?: { url?: string | undefined } | undefined;
  user?: unknown;
  extra?: Record<string, unknown> | undefined;
  exception?: { values?: { value?: string | undefined }[] | undefined } | undefined;
}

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
 * Nothing anyone wrote and no credential leaves the device (CONSTRAINTS.md): no request
 * bodies, headers, cookies, query strings or user details; extra fields go through the same
 * redaction as logs; long error messages are cut.
 */
export function scrubEvent<E extends ScrubbableEvent>(event: E): E {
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
export function keepBreadcrumb(b: { category?: string | undefined }): boolean {
  const c = b.category ?? "";
  return c !== "console" && !c.startsWith("ui.");
}
