export interface LiveReadSink<T> {
  value(v: T): void;
  error(err: unknown): void;
  /** False once the screen has gone; nothing is delivered after that. */
  alive?: () => boolean;
}

/**
 * Runs `read` now and again on every `trigger()`. Triggers that arrive while a read runs
 * collapse into one more read, so a streaming answer can't queue a read per token. A failed
 * read is reported and never drops the read that is owed after it.
 */
export function liveRead<T>(read: () => Promise<T>, sink: LiveReadSink<T>): () => void {
  const alive = sink.alive ?? (() => true);
  let running = false;
  let again = false;
  const run = async () => {
    if (running) {
      again = true;
      return;
    }
    running = true;
    try {
      do {
        again = false;
        try {
          const v = await read();
          if (alive()) sink.value(v);
        } catch (err) {
          if (alive()) sink.error(err);
        }
      } while (again && alive());
    } finally {
      running = false;
    }
  };
  return () => {
    if (alive()) void run();
  };
}
