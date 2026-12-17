import type { ErrorReporter } from "./errors";
import { redact } from "./redact";

export type Level = "debug" | "info" | "warn" | "error";
const RANK: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };

/** Only ids, counts, codes, timings and errors belong here. Content is redacted regardless. */
export type Fields = Record<string, unknown>;
export type LogLine = { ts: number; level: Level; service: string; event: string } & Fields;

export interface Sink {
  write(line: LogLine): void;
}

export interface Logger {
  debug(event: string, fields?: Fields): void;
  info(event: string, fields?: Fields): void;
  warn(event: string, fields?: Fields): void;
  error(event: string, fields?: Fields): void;
  child(fields: Fields): Logger;
}

export interface LoggerOptions {
  service: string;
  sink: Sink;
  level?: Level;
  now?: () => number;
  /** Error-level lines that carry an `err` are also sent here, such as Sentry. */
  reporter?: ErrorReporter;
}

export function createLogger(opts: LoggerOptions, context: Fields = {}): Logger {
  const min = RANK[opts.level ?? "debug"];
  const now = opts.now ?? Date.now;
  const emit = (level: Level, event: string, fields: Fields = {}) => {
    if (RANK[level] < min) return;
    const safe = redact({ ...context, ...fields }) as Fields;
    try {
      opts.sink.write({ ts: now(), level, service: opts.service, event, ...safe });
      if (level === "error" && fields.err !== undefined && opts.reporter) {
        const { err: _err, ...rest } = safe;
        opts.reporter.capture(fields.err, { event, service: opts.service, ...rest });
      }
    } catch {
      // Logging must never break the request it describes.
    }
  };
  return {
    debug: (e, f) => emit("debug", e, f),
    info: (e, f) => emit("info", e, f),
    warn: (e, f) => emit("warn", e, f),
    error: (e, f) => emit("error", e, f),
    child: (fields) => createLogger(opts, { ...context, ...fields }),
  };
}
