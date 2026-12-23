import { describe, expect, it } from "vitest";
import {
  GOOGLE_RETURN_PATH,
  leaveForGoogle,
  needsGoogleRedirect,
  takeGoogleReturn,
} from "./google-redirect";

/** A tab's storage. */
function storage(): Storage {
  const kept = new Map<string, string>();
  return {
    getItem: (k) => kept.get(k) ?? null,
    setItem: (k, v) => void kept.set(k, v),
    removeItem: (k) => void kept.delete(k),
    clear: () => kept.clear(),
    key: () => null,
    get length() {
      return kept.size;
    },
  };
}

const leave = (s: Storage, more: Partial<Parameters<typeof leaveForGoogle>[0]> = {}) =>
  leaveForGoogle({
    clientId: "client-1",
    nonce: "nonce-1",
    origin: "https://prism.example",
    next: "/app-sign-in?challenge=abc&redirect=prism%3A%2F%2Fauth",
    carried: null,
    storage: s,
    now: 1_000,
    random: () => "state-1",
    ...more,
  });

describe("who signs in on Google's own page", () => {
  const mac =
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15";
  it("an iPhone, and an iPad that calls itself a Mac", () => {
    const iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15";
    expect(needsGoogleRedirect({ userAgent: iphone, platform: "iPhone", maxTouchPoints: 5 })).toBe(
      true,
    );
    expect(needsGoogleRedirect({ userAgent: mac, platform: "MacIntel", maxTouchPoints: 5 })).toBe(
      true,
    );
  });
  it("not a Mac, an Android phone or a Windows laptop with a touch screen", () => {
    expect(needsGoogleRedirect({ userAgent: mac, platform: "MacIntel", maxTouchPoints: 0 })).toBe(
      false,
    );
    const android = "Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 Chrome/140.0";
    expect(
      needsGoogleRedirect({ userAgent: android, platform: "Linux armv81", maxTouchPoints: 5 }),
    ).toBe(false);
    const windows = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0";
    expect(needsGoogleRedirect({ userAgent: windows, platform: "Win32", maxTouchPoints: 10 })).toBe(
      false,
    );
  });
});

describe("leaving for Google", () => {
  it("asks for an ID token with our nonce, to come back to one fixed address", () => {
    const url = new URL(leave(storage()));
    expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: "client-1",
      redirect_uri: `https://prism.example${GOOGLE_RETURN_PATH}`,
      response_type: "id_token",
      scope: "openid email",
      nonce: "nonce-1",
      state: "state-1",
      prompt: "select_account",
    });
  });

  it("makes a new state each time", () => {
    const s = storage();
    const a = new URL(leaveForGoogle({ ...base(s) })).searchParams.get("state");
    const b = new URL(leaveForGoogle({ ...base(s) })).searchParams.get("state");
    expect(a).toMatch(/^[A-Za-z0-9_-]{20,}$/);
    expect(a).not.toBe(b);
  });
});

const base = (s: Storage) => ({
  clientId: "client-1",
  nonce: "nonce-1",
  origin: "https://prism.example",
  next: "/",
  carried: null,
  storage: s,
});

describe("coming back from Google", () => {
  it("gives the token, where they were, and what they had typed, once", () => {
    const s = storage();
    leave(s, { next: "/", carried: { text: "What is a prism?", send: true } });
    const hash = "#state=state-1&id_token=a.b.c&authuser=0&prompt=none";
    expect(takeGoogleReturn(hash, s, 60_000)).toEqual({
      credential: "a.b.c",
      next: "/",
      carried: { text: "What is a prism?", send: true },
    });
    // The same address opened again (Back, a reload) is nothing.
    expect(takeGoogleReturn(hash, s, 61_000)).toBeNull();
  });

  it("goes back to the page the phone app opened", () => {
    const s = storage();
    leave(s);
    expect(takeGoogleReturn("#id_token=a.b.c&state=state-1", s, 2_000)).toMatchObject({
      credential: "a.b.c",
      next: "/app-sign-in?challenge=abc&redirect=prism%3A%2F%2Fauth",
      carried: null,
    });
  });

  it("refuses a token that isn't the answer to what this tab asked", () => {
    const s = storage();
    leave(s);
    expect(takeGoogleReturn("#id_token=a.b.c&state=someone-elses", s, 2_000)).toBeNull();
    // And the question is spent: the real answer can't be replayed after a wrong one.
    expect(takeGoogleReturn("#id_token=a.b.c&state=state-1", s, 2_000)).toBeNull();
    expect(takeGoogleReturn("#id_token=a.b.c&state=state-1", storage(), 2_000)).toBeNull();
  });

  it("refuses an answer that took longer than the nonce lasts", () => {
    const s = storage();
    leave(s);
    expect(
      takeGoogleReturn("#id_token=a.b.c&state=state-1", s, 1_000 + 10 * 60_000 + 1),
    ).toBeNull();
  });

  it("comes back without a token when they said no at Google, to where they were", () => {
    const s = storage();
    leave(s, { next: "/settings", carried: { text: "Kept", send: false } });
    expect(takeGoogleReturn("#error=access_denied&state=state-1", s, 2_000)).toEqual({
      credential: null,
      next: "/settings",
      carried: { text: "Kept", send: false },
      cancelled: true,
    });
  });

  it("says so when Google answers with an error, in the address or after the #", () => {
    const s = storage();
    leave(s);
    expect(takeGoogleReturn("?error=server_error&state=state-1", s, 2_000)).toMatchObject({
      credential: null,
      cancelled: false,
    });
  });

  it("never goes on to another site", () => {
    for (const next of ["//evil.example/x", "https://evil.example", "\\\\evil.example", "x"]) {
      const s = storage();
      leave(s, { next });
      expect(takeGoogleReturn("#id_token=a.b.c&state=state-1", s, 2_000)).toMatchObject({
        next: "/",
      });
    }
  });

  it("is nothing when the tab's note is unreadable", () => {
    const s = storage();
    s.setItem("prism.google", "{not json");
    expect(takeGoogleReturn("#id_token=a.b.c&state=state-1", s, 2_000)).toBeNull();
  });
});
