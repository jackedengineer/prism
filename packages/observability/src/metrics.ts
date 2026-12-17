/**
 * Aggregate signals (rate, errors, duration). Labels must come from small fixed sets:
 * route templates, status classes, model ids, error codes. Never user, workspace or run ids.
 */
export interface Metrics {
  /** One data point. `labels` are low-cardinality; `values` are numbers such as durations. */
  record(name: string, labels: Record<string, string>, values?: Record<string, number>): void;
}

export const noopMetrics: Metrics = { record() {} };

export function memoryMetrics(): Metrics & {
  points: { name: string; labels: Record<string, string>; values: Record<string, number> }[];
} {
  const points: {
    name: string;
    labels: Record<string, string>;
    values: Record<string, number>;
  }[] = [];
  return { points, record: (name, labels, values = {}) => points.push({ name, labels, values }) };
}

/** Status class label, e.g. 404 → "4xx". */
export function statusClass(status: number): string {
  return `${Math.floor(status / 100)}xx`;
}
