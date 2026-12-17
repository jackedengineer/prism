import type { Fields } from "./logger";

/** Where unexpected errors go besides the log, such as Sentry. Optional by design. */
export interface ErrorReporter {
  capture(err: unknown, context?: Fields): void;
}

export const noopReporter: ErrorReporter = { capture() {} };
