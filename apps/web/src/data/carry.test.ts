import { beforeEach, describe, expect, it } from "vitest";
import { carry } from "./carry";

describe("what is typed before signing in", () => {
  beforeEach(() => {
    carry.take();
  });

  it("is handed over once", () => {
    carry.keep("Compare two pricing models");
    expect(carry.take()).toEqual({ text: "Compare two pricing models", send: false });
    expect(carry.take()).toBeNull();
  });

  it("is sent on arrival only when sending is what asked for the sign-in", () => {
    carry.keep("Send me");
    carry.thenSend(true);
    expect(carry.take()).toEqual({ text: "Send me", send: true });
    carry.keep("Later text");
    expect(carry.take()).toEqual({ text: "Later text", send: false });
  });

  it("forgets a send that was called off", () => {
    carry.keep("Not yet");
    carry.thenSend(true);
    carry.thenSend(false);
    expect(carry.take()?.send).toBe(false);
  });

  it("carries nothing for an empty box, and never sends one", () => {
    carry.keep("   \n");
    carry.thenSend(true);
    expect(carry.take()).toBeNull();
    carry.keep("Next");
    expect(carry.take()).toEqual({ text: "Next", send: false });
  });

  it("keeps the text exactly as typed", () => {
    carry.keep("  two lines\n  kept  ");
    expect(carry.take()?.text).toBe("  two lines\n  kept  ");
  });
});
