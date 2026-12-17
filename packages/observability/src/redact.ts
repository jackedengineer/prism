/**
 * Logs must never hold what users wrote or any credential (architecture §18).
 * Callers should only pass ids, counts, codes and timings; this is the safety net.
 */
const CONTENT_KEYS = new Set([
  "text",
  "content",
  "parts",
  "title",
  "prompt",
  "body",
  "draft",
  "query",
  "q",
  "email",
]);
const SECRET_KEY = /auth|token|secret|password|passwd|api.?key|cookie|dsn|signature/i;
const MAX_STRING = 512;
const MAX_DEPTH = 5;
export const REDACTED = "[redacted]";

export function redact(value: unknown, depth = 0): unknown {
  if (value instanceof Error) return serializeError(value);
  if (typeof value === "string") {
    return value.length > MAX_STRING ? `${value.slice(0, MAX_STRING)}…[cut]` : value;
  }
  if (value === null || typeof value !== "object") return value;
  if (depth >= MAX_DEPTH) return "[deep]";
  if (Array.isArray(value)) return value.slice(0, 50).map((v) => redact(v, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [key, v] of Object.entries(value)) {
    out[key] = CONTENT_KEYS.has(key) || SECRET_KEY.test(key) ? REDACTED : redact(v, depth + 1);
  }
  return out;
}

function serializeError(err: Error): Record<string, unknown> {
  const out: Record<string, unknown> = {
    name: err.name,
    message: redact(err.message),
    stack: err.stack?.split("\n").slice(0, 12).join("\n"),
  };
  const code = (err as { code?: unknown }).code;
  if (typeof code === "string" || typeof code === "number") out.code = code;
  if (err.cause !== undefined) out.cause = redact(err.cause, 1);
  return out;
}
