import { RunEvent, type RunStatus } from "@prism/protocol";
import { backoffDelay } from "@prism/sync";

/** A live answer as this tab has received it. Streaming text lives only in memory (§15). */
export interface StreamState {
  text: string;
  status: RunStatus | null;
  /** The next event offset to ask for. */
  nextOffset: number;
  /** When the first text arrived, for the first-word timing. */
  firstTextAt: number | null;
  error: string | null;
  /** Can't reach the stream; the saved answer arrives through sync either way. */
  unreachable: boolean;
}

export interface StreamDeps {
  url: (runId: string) => string;
  getToken: () => Promise<string>;
  /** The server refused the token: drop the cached one so the retry gets a new one. */
  onTokenRefused?: () => void;
  fetchImpl?: typeof fetch;
  now?: () => number;
  /** Retry timing; tests pass zero. */
  delay?: (attempt: number) => number;
}

/** Gives up retrying after this many failed connections in a row. */
const MAX_ATTEMPTS = 8;

type Listener = (s: StreamState) => void;

/**
 * Reads one answer's events over SSE with fetch (EventSource can't send the token header),
 * and reconnects from the last offset it saw. One per run per tab, shared by every view.
 */
export class RunStream {
  private state: StreamState = {
    text: "",
    status: null,
    nextOffset: 0,
    firstTextAt: null,
    error: null,
    unreachable: false,
  };
  private readonly listeners = new Set<Listener>();
  private abort: AbortController | null = null;
  private closed = false;
  private running = false;
  /** The stream said it is finished. */
  private sawDone = false;

  constructor(
    readonly runId: string,
    private readonly deps: StreamDeps,
  ) {}

  get current(): StreamState {
    return this.state;
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    if (this.listeners.size === 1 && !this.running && !this.sawDone) void this.run();
    fn(this.state);
    return () => {
      this.listeners.delete(fn);
    };
  }

  close(): void {
    this.closed = true;
    this.abort?.abort();
  }

  private async run(): Promise<void> {
    this.running = true;
    try {
      await this.connectLoop();
    } finally {
      this.running = false;
    }
  }

  private async connectLoop(): Promise<void> {
    const fetchImpl = this.deps.fetchImpl ?? fetch;
    const delay = this.deps.delay ?? ((a: number) => backoffDelay(a, Math.random));
    for (let attempt = 0; !this.closed && !this.sawDone; attempt++) {
      if (attempt >= MAX_ATTEMPTS) {
        this.set({ unreachable: true });
        return;
      }
      if (attempt > 0) await new Promise((r) => setTimeout(r, delay(attempt)));
      this.abort = new AbortController();
      try {
        const res = await fetchImpl(this.deps.url(this.runId), {
          headers: {
            Authorization: `Bearer ${await this.deps.getToken()}`,
            ...(this.state.nextOffset > 0
              ? { "Last-Event-ID": String(this.state.nextOffset - 1) }
              : {}),
          },
          signal: this.abort.signal,
        });
        if (res.status === 404) {
          // Cleaned up an hour after it was saved, or deleted: the saved message is the answer.
          this.set({ unreachable: true });
          return;
        }
        if (res.status === 401) this.deps.onTokenRefused?.();
        if (!res.ok || !res.body) throw new Error(`stream ${res.status}`);
        const before = this.state.nextOffset;
        await this.read(res.body);
        if (this.state.nextOffset > before) attempt = -1; // made progress: start counting again
      } catch {
        if (this.closed) return;
      } finally {
        this.abort = null;
      }
    }
  }

  private async read(body: ReadableStream<Uint8Array>): Promise<void> {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return;
      buffer += decoder.decode(value, { stream: true });
      let end = buffer.indexOf("\n\n");
      while (end !== -1) {
        this.onFrame(buffer.slice(0, end));
        buffer = buffer.slice(end + 2);
        end = buffer.indexOf("\n\n");
      }
    }
  }

  private onFrame(frame: string): void {
    const data = frame
      .split("\n")
      .filter((l) => l.startsWith("data: "))
      .map((l) => l.slice(6))
      .join("\n");
    if (!data) return; // heartbeat
    const parsed = RunEvent.safeParse(JSON.parse(data));
    if (!parsed.success) return;
    const e = parsed.data;
    if (e.offset < this.state.nextOffset) return; // already seen
    const next: Partial<StreamState> = { nextOffset: e.offset + 1 };
    switch (e.type) {
      case "text":
        next.text = this.state.text + e.text;
        if (this.state.firstTextAt === null) next.firstTextAt = (this.deps.now ?? Date.now)();
        break;
      case "status":
        next.status = e.status;
        break;
      case "error":
        next.error = e.message;
        break;
      case "done":
        next.status = e.status;
        // A declined answer's text is withdrawn, from this screen too (architecture §12).
        if (e.status === "blocked") next.text = "";
        this.sawDone = true;
        break;
      default:
        break;
    }
    this.set(next);
  }

  private set(patch: Partial<StreamState>): void {
    this.state = { ...this.state, ...patch };
    for (const fn of this.listeners) fn(this.state);
  }
}

/** One stream per run in this tab. */
export class StreamRegistry {
  private readonly streams = new Map<string, RunStream>();
  constructor(private readonly deps: StreamDeps) {}

  get(runId: string): RunStream {
    let s = this.streams.get(runId);
    if (!s) {
      s = new RunStream(runId, this.deps);
      this.streams.set(runId, s);
    }
    return s;
  }
}
