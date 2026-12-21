import { describe, expect, it } from "vitest";
import type { AppEnv } from "./env";
import { sentryOptions } from "./telemetry";

const base = { ENVIRONMENT: "staging" } as unknown as AppEnv;

describe("sentryOptions", () => {
  it("stays off without a DSN", () => {
    expect(sentryOptions(base).enabled).toBe(false);
  });

  it("tags errors with the deployed release, so they map to source and to a deploy", () => {
    const options = sentryOptions({
      ...base,
      SENTRY_DSN: "https://k@o1.ingest.sentry.io/1",
      SENTRY_RELEASE: "prism@abc123",
    });
    expect(options).toMatchObject({
      enabled: true,
      environment: "staging",
      release: "prism@abc123",
    });
  });

  it("sends no request bodies, headers, cookies or user details", () => {
    expect(sentryOptions(base).dataCollection).toEqual({
      userInfo: false,
      httpBodies: [],
      httpHeaders: false,
      cookies: false,
      urlQueryParams: false,
    });
  });
});
