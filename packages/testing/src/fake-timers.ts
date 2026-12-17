/** Timers a test fires by hand, so reconnect backoff never makes a test wait. */
export class ManualTimers {
  private next = 1;
  private readonly timers = new Map<number, () => void>();

  set = (fn: () => void, _ms: number): unknown => {
    const id = this.next++;
    this.timers.set(id, fn);
    return id;
  };

  clear = (handle: unknown): void => {
    this.timers.delete(handle as number);
  };

  /** Fires every pending timer once. Returns how many fired. */
  fireAll(): number {
    const due = [...this.timers.entries()];
    this.timers.clear();
    for (const [, fn] of due) fn();
    return due.length;
  }

  get pending(): number {
    return this.timers.size;
  }
}
