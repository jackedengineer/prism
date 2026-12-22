import type { TelemetryMetric } from "@prism/protocol";

/** Messages and answers waiting to be seen. Old ones are forgotten so memory stays flat. */
const MAX_WAITING = 32;

/**
 * Times what people feel: how long a message they sent takes to appear (echo_ms) and how long
 * until its answer's first words (first_text_ms). Both start when the message is saved, which
 * is the same moment Enter is pressed, and count only for messages sent from this tab.
 */
export class Timings {
  private readonly echoes = new Map<string, number>();
  private readonly answers = new Map<string, number>();

  constructor(
    private readonly record: (name: TelemetryMetric, value: number) => void,
    private readonly now: () => number = () => performance.now(),
  ) {}

  sent(messageId: string, runId: string): void {
    const t = this.now();
    remember(this.echoes, messageId, t);
    remember(this.answers, runId, t);
  }

  /** The message is on screen. */
  shown(messageId: string): void {
    this.done(this.echoes, messageId, "echo_ms");
  }

  /** The answer's first words are on screen. */
  firstText(runId: string): void {
    this.done(this.answers, runId, "first_text_ms");
  }

  private done(map: Map<string, number>, id: string, name: TelemetryMetric): void {
    const start = map.get(id);
    if (start === undefined) return;
    map.delete(id);
    this.record(name, this.now() - start);
  }
}

function remember(map: Map<string, number>, id: string, t: number): void {
  map.set(id, t);
  if (map.size > MAX_WAITING) {
    const oldest = map.keys().next().value;
    if (oldest !== undefined) map.delete(oldest);
  }
}
