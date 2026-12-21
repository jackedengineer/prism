import { describe, expect, it } from "vitest";
import { describeSync } from "./sync-status";

describe("describeSync", () => {
  it("counts messages, not the changes behind them", () => {
    expect(describeSync("offline", { messages: 1, other: 3 })).toBe(
      "Offline. 1 message waiting to send.",
    );
    expect(describeSync("offline", { messages: 2, other: 0 })).toBe(
      "Offline. 2 messages waiting to send.",
    );
  });

  it("mentions other changes only when no message is waiting", () => {
    expect(describeSync("offline", { messages: 0, other: 2 })).toBe(
      "Offline. Changes waiting to send.",
    );
    expect(describeSync("live", { messages: 0, other: 0 })).toBe("Up to date");
    expect(describeSync("live", { messages: 0, other: 1 })).toBe("Saving changes");
    expect(describeSync("connecting", { messages: 1, other: 0 })).toBe(
      "Connecting. 1 message waiting to send.",
    );
  });
});
