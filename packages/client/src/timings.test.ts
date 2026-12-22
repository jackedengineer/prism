import { describe, expect, it } from "vitest";
import { Timings } from "./timings";

function setup() {
  const recorded: [string, number][] = [];
  let now = 1000;
  const timings = new Timings(
    (name, value) => recorded.push([name, value]),
    () => now,
  );
  return { timings, recorded, advance: (ms: number) => (now += ms) };
}

describe("Timings", () => {
  it("records how long a sent message took to appear, once", () => {
    const { timings, recorded, advance } = setup();
    timings.sent("m1", "r1");
    advance(27);
    timings.shown("m1");
    timings.shown("m1"); // the full read shows it again
    expect(recorded).toEqual([["echo_ms", 27]]);
  });

  it("records the wait for an answer's first words, once", () => {
    const { timings, recorded, advance } = setup();
    timings.sent("m1", "r1");
    advance(400);
    timings.firstText("r1");
    advance(50);
    timings.firstText("r1");
    expect(recorded).toEqual([["first_text_ms", 400]]);
  });

  it("ignores messages and answers this tab didn't send", () => {
    const { timings, recorded } = setup();
    timings.shown("from-another-device");
    timings.firstText("someone-elses-run");
    expect(recorded).toEqual([]);
  });

  it("forgets the oldest when many are never shown, so it can't grow without bound", () => {
    const { timings, recorded, advance } = setup();
    for (let i = 0; i < 100; i++) timings.sent(`m${i}`, `r${i}`);
    advance(10);
    timings.shown("m0");
    timings.shown("m99");
    expect(recorded).toEqual([["echo_ms", 10]]);
  });
});
