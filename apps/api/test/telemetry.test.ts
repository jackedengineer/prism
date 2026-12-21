import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { BASE, signIn } from "./helpers";

const send = (body: unknown, token?: string) =>
  exports.default.fetch(`${BASE}/v1/telemetry`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });

describe("POST /v1/telemetry", () => {
  it("accepts allowlisted timings from a signed-in device", async () => {
    const s = await signIn();
    const res = await send({ points: [{ name: "echo_ms", value: 31, platform: "web" }] }, s.token);
    expect(res.status).toBe(204);
  });

  it("refuses a report with anything outside the allowlist", async () => {
    const s = await signIn();
    const res = await send(
      { points: [{ name: "echo_ms", value: 31, platform: "web", text: "hi" }] },
      s.token,
    );
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("bad_request");
  });

  it("refuses a report without a sign-in", async () => {
    const res = await send({ points: [{ name: "echo_ms", value: 31, platform: "web" }] });
    expect(res.status).toBe(401);
  });
});
