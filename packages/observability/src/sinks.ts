import type { LogLine, Sink } from "./logger";

/**
 * One JSON object per line on the console. Cloudflare Workers Logs indexes these fields,
 * so `event`, `traceId` and `runId` are queryable without parsing.
 */
export const consoleSink: Sink = {
  write(line) {
    const out = JSON.stringify(line);
    if (line.level === "error") console.error(out);
    else if (line.level === "warn") console.warn(out);
    else console.log(out);
  },
};

export function memorySink(): Sink & { lines: LogLine[] } {
  const lines: LogLine[] = [];
  return { lines, write: (line) => lines.push(line) };
}
