import { describe, expect, it } from "vitest";
import { liveRead } from "./live-read";

const tick = () => new Promise((r) => setTimeout(r, 0));

describe("liveRead", () => {
  it("collapses changes during a read into one more read", async () => {
    let n = 0;
    const seen: number[] = [];
    const trigger = liveRead(
      async () => {
        await tick();
        return ++n;
      },
      { value: (v) => seen.push(v), error: () => {} },
    );
    trigger();
    trigger();
    trigger();
    await new Promise((r) => setTimeout(r, 20));
    expect(seen).toEqual([1, 2]);
  });

  it("still makes the read it owes after a read fails, and keeps going on later changes", async () => {
    let n = 0;
    const seen: number[] = [];
    const errors: unknown[] = [];
    const trigger = liveRead(
      async () => {
        await tick();
        n++;
        if (n === 1) throw new Error("owner changed");
        return n;
      },
      { value: (v) => seen.push(v), error: (e) => errors.push(e) },
    );
    trigger();
    trigger(); // arrives while the first read is failing
    await new Promise((r) => setTimeout(r, 20));
    expect(errors).toHaveLength(1);
    expect(seen).toEqual([2]);
    trigger();
    await new Promise((r) => setTimeout(r, 20));
    expect(seen).toEqual([2, 3]);
  });

  it("stops delivering once stopped", async () => {
    const seen: number[] = [];
    let stop = false;
    const trigger = liveRead(async () => 1, {
      value: (v) => seen.push(v),
      error: () => {},
      alive: () => !stop,
    });
    stop = true;
    trigger();
    await tick();
    expect(seen).toEqual([]);
  });
});
