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
  /** App addresses phone sign-in codes may go to (see isAllowedRedirect). */
  APP_REDIRECTS?: string;
  /** AI companies this deployment has keys for (see policyFrom). The API needs only the names. */
  AI_COMPANIES?: string;
  /** What one person's answers may cost in a UTC day, in micro-dollars. */
  DAILY_LIMIT_MICROS?: string;
  /** Development and tests only: simulated models to offer, to try asking several at once. */
  SIMULATED_MODELS?: string;
  /** Runner only. */
  ANTHROPIC_API_KEY?: string;
  /** Development and tests only: a stand-in for Anthropic's server. */
  ANTHROPIC_BASE_URL?: string;
  /** Development and tests only: a key set that stands in for Google's. */
  GOOGLE_TEST_JWKS?: string;
};
