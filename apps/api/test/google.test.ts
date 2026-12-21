import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { describe, expect, it } from "vitest";
import { verifyGoogleIdToken } from "../src/accounts/google";

const CLIENT_ID = "123-web.apps.googleusercontent.com";
const NONCE = "a".repeat(64);

/** Stands in for Google: a key pair whose public half is the key set we trust. */
async function google() {
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const jwk = { ...(await exportJWK(publicKey)), kid: "k1", alg: "RS256" };
  const keys = createLocalJWKSet({ keys: [jwk] });
  const sign = (claims: Record<string, unknown>, opts: { exp?: string; kid?: string } = {}) =>
    new SignJWT({ email: "person@gmail.com", email_verified: true, nonce: NONCE, ...claims })
      .setProtectedHeader({ alg: "RS256", kid: opts.kid ?? "k1" })
      .setIssuer((claims.iss as string) ?? "https://accounts.google.com")
      .setAudience((claims.aud as string) ?? CLIENT_ID)
      .setSubject("1234567890")
      .setIssuedAt()
      .setExpirationTime(opts.exp ?? "1h")
      .sign(privateKey);
  return { keys, sign };
}

const verify = (token: string, keys: ReturnType<typeof createLocalJWKSet>) =>
  verifyGoogleIdToken(token, { clientIds: [CLIENT_ID], nonce: NONCE, keys });

describe("Google ID tokens", () => {
  it("accept a token Google signed for us, naming the person by sub", async () => {
    const { keys, sign } = await google();
    await expect(verify(await sign({}), keys)).resolves.toEqual({
      subject: "1234567890",
      email: "person@gmail.com",
      emailVerified: true,
    });
  });

  it("accept both spellings of Google's issuer", async () => {
    const { keys, sign } = await google();
    await expect(verify(await sign({ iss: "accounts.google.com" }), keys)).resolves.toBeTruthy();
  });

  it.each([
    ["another app's audience", { aud: "someone-else.apps.googleusercontent.com" }],
    ["another issuer", { iss: "https://evil.example.com" }],
    ["a different nonce", { nonce: "b".repeat(64) }],
    ["no nonce", { nonce: undefined }],
  ])("refuse a token with %s", async (_name, claims) => {
    const { keys, sign } = await google();
    await expect(verify(await sign(claims), keys)).rejects.toMatchObject({
      body: { code: "unauthorized" },
    });
  });

  it("refuse an expired token and one signed by a key we don't trust", async () => {
    const { keys, sign } = await google();
    await expect(verify(await sign({}, { exp: "-1m" }), keys)).rejects.toMatchObject({
      body: { code: "unauthorized" },
    });
    const stranger = await google();
    await expect(verify(await stranger.sign({}), keys)).rejects.toMatchObject({
      body: { code: "unauthorized" },
    });
  });

  it("don't trust an unverified email", async () => {
    const { keys, sign } = await google();
    const who = await verify(await sign({ email_verified: false }), keys);
    expect(who.emailVerified).toBe(false);
  });
});
