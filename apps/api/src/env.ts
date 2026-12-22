import type { RunObject } from "./run/object";
import type { WorkspaceObject } from "./workspace/object";

/**
 * Bindings from wrangler.jsonc, with the object namespaces typed by their own classes
 * (the exported classes are Sentry-wrapped, which hides their RPC methods from `wrangler types`),
 * plus optional secrets.
 */
export type AppEnv = Omit<Env, "WORKSPACE" | "RUN"> & {
  WORKSPACE: DurableObjectNamespace<WorkspaceObject>;
  RUN: DurableObjectNamespace<RunObject>;
  /** Enables error reporting to Sentry when set. */
  SENTRY_DSN?: string;
  /** Set by the deploy (prism@<commit>), so errors map to source maps and a deploy. */
  SENTRY_RELEASE?: string;
  /** Comma-separated Google OAuth client IDs whose ID tokens we accept. */
  GOOGLE_CLIENT_IDS?: string;
  /** App address schemes phone sign-in codes may go to: `prism`, plus `exp` outside production. */
  APP_REDIRECT_SCHEMES?: string;
  /** Development and tests only: a key set that stands in for Google's. */
  GOOGLE_TEST_JWKS?: string;
};
