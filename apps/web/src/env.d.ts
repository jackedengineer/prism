/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Where the API lives; local development uses http://localhost:8787. */
  readonly VITE_API_URL?: string;
  /** Sentry project for the web app. Public by nature (it ships in the page); unset = off. */
  readonly VITE_SENTRY_DSN?: string;
  /** Release name for error reports, such as the commit. */
  readonly VITE_RELEASE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
