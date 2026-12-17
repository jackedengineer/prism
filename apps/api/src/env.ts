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
};
