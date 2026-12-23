import { landing } from "./landing";

describe("where a message you just sent comes to rest", () => {
  it("is the top of the page for the first message of a thread", () => {
    expect(landing(700, true)).toBe(12);
  });

  it("is about a fifth of the way down after that, so the end of the last answer stays in view", () => {
    expect(landing(700, false)).toBe(154);
  });

  it("never leaves too little of the last answer, or too little room for the new one", () => {
    expect(landing(260, false)).toBe(72);
    expect(landing(1200, false)).toBe(168);
  });

  it("is the top until the page has been measured", () => {
    expect(landing(0, false)).toBe(12);
  });
});
