// @vitest-environment node

import { describe, expect, it } from "vitest";
import { forget, initialOf, remember, remembered, whoLabel } from "./who";

function storage() {
  const items = new Map<string, string>();
  return {
    getItem: (k: string) => items.get(k) ?? null,
    setItem: (k: string, v: string) => void items.set(k, v),
    removeItem: (k: string) => void items.delete(k),
    items,
  };
}

describe("who is signed in, remembered on this browser", () => {
  it("is there at once the next time the same account opens the app", () => {
    const s = storage();
    remember(s, { userId: "u1", provider: "google", email: "sam@example.com" });
    expect(remembered(s, "u1")).toEqual({ provider: "google", email: "sam@example.com" });
  });

  it("is never shown to a different account", () => {
    const s = storage();
    remember(s, { userId: "u1", provider: "google", email: "sam@example.com" });
    expect(remembered(s, "u2")).toBeNull();
  });

  it("is gone after signing out", () => {
    const s = storage();
    remember(s, { userId: "u1", provider: "google", email: "sam@example.com" });
    forget(s);
    expect(remembered(s, "u1")).toBeNull();
    expect(s.items.size).toBe(0);
  });

  it("ignores what it can't read", () => {
    const s = storage();
    s.setItem("prism.who", "{not json");
    expect(remembered(s, "u1")).toBeNull();
    s.setItem("prism.who", JSON.stringify({ userId: "u1", email: 7 }));
    expect(remembered(s, "u1")).toBeNull();
  });
});

describe("how the account is named", () => {
  it("is the address, when there is one", () => {
    expect(whoLabel({ provider: "google", email: "sam@example.com" })).toBe("sam@example.com");
  });

  it("says so for a development account, and when it isn't known yet", () => {
    expect(whoLabel({ provider: "dev", email: null })).toBe("Development account");
    expect(whoLabel(null)).toBe("Signed in");
  });

  it("takes the first letter of the address for the round mark, or none", () => {
    expect(initialOf({ provider: "google", email: "sam@example.com" })).toBe("S");
    expect(initialOf({ provider: "google", email: "élan@example.com" })).toBe("É");
    expect(initialOf({ provider: "dev", email: null })).toBeNull();
    expect(initialOf(null)).toBeNull();
  });
});
