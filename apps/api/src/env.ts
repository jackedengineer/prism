/** Bindings from wrangler.jsonc plus optional secrets that `wrangler types` can't see. */
export type AppEnv = Env & {
  /** Enables error reporting to Sentry when set. */
  SENTRY_DSN?: string;
};
