export interface SentMessage {
  threadId: string;
  messageId: string;
  /** The answer it asked for, so Stop works before the thread has been read. */
  runId: string;
  /** Every answer it asked for, when several models were asked at once. */
  runIds?: readonly string[];
  text: string;
}

const EMPTY: readonly SentMessage[] = [];
/** A thread never has more waiting to be read than this; older ones are dropped. */
const MAX_PER_THREAD = 20;

/**
 * Messages this tab just sent, shown at once while the thread's next read catches up (brief:
 * on screen within 50 ms). Reads queue behind other database work, such as saving an answer
 * that just finished, so a message must never wait for one to appear.
 */
export class SentMessages {
  private readonly byThread = new Map<string, readonly SentMessage[]>();
  private readonly listeners = new Set<() => void>();

  /** The same array until it changes, for useSyncExternalStore. */
  of(threadId: string): readonly SentMessage[] {
    return this.byThread.get(threadId) ?? EMPTY;
  }

  add(m: SentMessage): void {
    this.set(m.threadId, [...this.of(m.threadId), m].slice(-MAX_PER_THREAD));
  }

  remove(threadId: string, messageId: string): void {
    this.keep(threadId, (m) => m.messageId !== messageId);
  }

  /** Forgets the ones the thread's read now shows. */
  settle(threadId: string, shown: ReadonlySet<string>): void {
    this.keep(threadId, (m) => !shown.has(m.messageId));
  }

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  private keep(threadId: string, pred: (m: SentMessage) => boolean): void {
    const list = this.of(threadId);
    const next = list.filter(pred);
    if (next.length !== list.length) this.set(threadId, next);
  }

  private set(threadId: string, list: readonly SentMessage[]): void {
    if (list.length === 0) this.byThread.delete(threadId);
    else this.byThread.set(threadId, list);
    for (const fn of this.listeners) fn();
  }
}
