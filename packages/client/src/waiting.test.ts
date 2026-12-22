import { describe, expect, it } from "vitest";
import { STALE_WAITING_MS, shouldAskToSend } from "./waiting";

const at = 1_000_000;
const waiting = { waiting: true, withdrawable: true, waitingSince: at };

describe("shouldAskToSend", () => {
  it("asks after ten minutes of waiting while offline", () => {
    expect(shouldAskToSend(waiting, at + STALE_WAITING_MS - 1, "offline")).toBe(false);
    expect(shouldAskToSend(waiting, at + STALE_WAITING_MS, "offline")).toBe(true);
    expect(STALE_WAITING_MS).toBe(10 * 60_000);
  });

  it("never asks while connected, when the message may already be on its way", () => {
    expect(shouldAskToSend(waiting, at + STALE_WAITING_MS * 3, "live")).toBe(false);
    expect(shouldAskToSend(waiting, at + STALE_WAITING_MS * 3, "catching_up")).toBe(false);
  });

  it("never asks about a message that was sent", () => {
    expect(
      shouldAskToSend(
        { waiting: false, withdrawable: false, waitingSince: null },
        at + STALE_WAITING_MS,
        "offline",
      ),
    ).toBe(false);
  });

  it("never asks about a message that may have reached the server", () => {
    expect(
      shouldAskToSend({ ...waiting, withdrawable: false }, at + STALE_WAITING_MS, "offline"),
    ).toBe(false);
  });
});
