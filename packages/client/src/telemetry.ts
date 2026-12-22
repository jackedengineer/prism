import {
  MAX_TELEMETRY_POINTS,
  type TelemetryMetric,
  type TelemetryPlatform,
  type TelemetryPoint,
} from "@prism/protocol";

/** Never hold more than this; the oldest go first. Telemetry must not grow without bound. */
const MAX_QUEUED = 200;
const FLUSH_MS = 30_000;

export interface TelemetryDeps {
  url: string;
  getToken: () => Promise<string>;
  /** Which app sent it. Defaults to the web. */
  platform?: TelemetryPlatform;
  fetchImpl?: typeof fetch;
  /** Injected for tests; defaults to setInterval. */
  every?: (fn: () => void, ms: number) => () => void;
}

/**
 * Collects client timings and sends them in small batches: every 30 s, when 50 are waiting,
 * and when the page is hidden. A failed send is dropped rather than retried, so telemetry
 * can never compete with the user's own traffic. Names and numbers only (see TelemetryBatch).
 */
export class Telemetry {
  private queue: TelemetryPoint[] = [];
  private readonly stopTimer: () => void;

  constructor(private readonly deps: TelemetryDeps) {
    const every =
      deps.every ??
      ((fn, ms) => {
        const t = setInterval(fn, ms);
        return () => clearInterval(t);
      });
    this.stopTimer = every(() => void this.flush(), FLUSH_MS);
  }

  record(name: TelemetryMetric, value: number): void {
    if (!Number.isFinite(value) || value < 0) return;
    this.queue.push({
      name,
      value: Math.round(value * 1000) / 1000,
      platform: this.deps.platform ?? "web",
    });
    if (this.queue.length > MAX_QUEUED) this.queue.splice(0, this.queue.length - MAX_QUEUED);
    if (this.queue.length >= MAX_TELEMETRY_POINTS) void this.flush();
  }

  /** Sends what is waiting. `keepalive` lets the request outlive a closing page. */
  async flush(): Promise<void> {
    if (this.sending) return; // one request at a time, so offline sends can't pile up
    this.sending = true;
    try {
      await this.sendAll();
    } finally {
      this.sending = false;
    }
  }

  private sending = false;

  private async sendAll(): Promise<void> {
    while (this.queue.length > 0) {
      const points = this.queue.splice(0, MAX_TELEMETRY_POINTS);
      try {
        const res = await (this.deps.fetchImpl ?? fetch)(this.deps.url, {
          method: "POST",
          keepalive: true,
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${await this.deps.getToken()}`,
          },
          body: JSON.stringify({ points }),
        });
        if (!res.ok) return; // dropped: see the class comment
      } catch {
        return; // offline or blocked: dropped
      }
    }
  }

  get waiting(): number {
    return this.queue.length;
  }

  stop(): void {
    this.stopTimer();
  }
}
