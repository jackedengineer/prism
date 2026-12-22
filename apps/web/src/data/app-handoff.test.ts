// @vitest-environment node
import { describe, expect, it } from "vitest";
import { appAddressWith, handOff, parseHandoff } from "./app-handoff";

const challenge = "a".repeat(43);

describe("phone sign-in page", () => {
  it("reads the app's challenge and address from the link", () => {
    const search = `?challenge=${challenge}&redirect=${encodeURIComponent("prism://auth")}`;
    expect(parseHandoff(search)).toEqual({ challenge, redirect: "prism://auth" });
  });

  it.each(["", `?challenge=short&redirect=prism%3A%2F%2Fauth`, `?challenge=${challenge}`])(
    "refuses a link without a proper challenge and address: %s",
    (search) => {
      expect(parseHandoff(search)).toBeNull();
    },
  );

  it("asks the server for a code with this page's session and returns the app's address", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetchImpl = async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return Response.json({ code: "c0de-c0de-c0de-c0de", expiresAt: 1 });
    };
    const next = await handOff(
      { challenge, redirect: "prism://auth" },
      {
        getToken: async () => "tkn",
        fetchImpl,
      },
    );
    expect(next).toBe("prism://auth?code=c0de-c0de-c0de-c0de");
    expect(calls[0]?.url).toBe("/v1/auth/app-code");
    expect(calls[0]?.init.headers).toMatchObject({
      Authorization: "Bearer tkn",
      "X-Prism-Request": "1",
    });
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({
      challenge,
      redirect: "prism://auth",
    });
  });

  it("says so when the server won't hand to that address", async () => {
    const fetchImpl = async () => Response.json({ error: { code: "forbidden" } }, { status: 403 });
    await expect(
      handOff({ challenge, redirect: "prism://auth" }, { getToken: async () => "t", fetchImpl }),
    ).rejects.toThrow("not_allowed");
  });

  it("asks for a fresh sign-in when the server says this session is too old", async () => {
    const fetchImpl = async () =>
      Response.json({ error: { code: "unauthorized" } }, { status: 401 });
    await expect(
      handOff({ challenge, redirect: "prism://auth" }, { getToken: async () => "t", fetchImpl }),
    ).rejects.toThrow("signed_out");
  });

  it("tells the app when the person says no", () => {
    expect(appAddressWith("exp://u.expo.dev/p/--/auth?channel-name=preview", { code: "c" })).toBe(
      "exp://u.expo.dev/p/--/auth?channel-name=preview&code=c",
    );
    expect(appAddressWith("exp://10.0.0.2:8081/--/auth", { error: "cancelled" })).toBe(
      "exp://10.0.0.2:8081/--/auth?error=cancelled",
    );
  });
});
