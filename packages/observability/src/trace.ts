/** W3C trace context, so one id follows a change or an answer across Workers and objects. */
export interface TraceContext {
  traceId: string;
  spanId: string;
}

const HEADER = /^00-([0-9a-f]{32})-([0-9a-f]{16})-[0-9a-f]{2}$/;

function hex(bytes: number): string {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  let out = "";
  for (const b of buf) out += b.toString(16).padStart(2, "0");
  return out;
}

export function newTraceContext(): TraceContext {
  return { traceId: hex(16), spanId: hex(8) };
}

/** A new span inside the same trace. */
export function childSpan(parent: TraceContext): TraceContext {
  return { traceId: parent.traceId, spanId: hex(8) };
}

export function parseTraceparent(header: string | null | undefined): TraceContext | null {
  const m = header ? HEADER.exec(header.trim()) : null;
  if (!m?.[1] || !m[2]) return null;
  if (/^0+$/.test(m[1]) || /^0+$/.test(m[2])) return null;
  return { traceId: m[1], spanId: m[2] };
}

export function formatTraceparent(ctx: TraceContext): string {
  return `00-${ctx.traceId}-${ctx.spanId}-01`;
}
