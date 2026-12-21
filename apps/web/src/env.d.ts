/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Where the API lives, when not on this origin. Normally unset. */
  readonly VITE_API_URL?: string;
  /** Google OAuth client ID for "Sign in with Google". Public; unset = no Google button. */
  readonly VITE_GOOGLE_CLIENT_ID?: string;
  /** "1" shows the development sign-in button (local runs and browser tests only). */
  readonly VITE_DEV_SIGN_IN?: string;
  /** Sentry project for the web app. Public by nature (it ships in the page); unset = off. */
  readonly VITE_SENTRY_DSN?: string;
  /** Release name for error reports, such as the commit. */
  readonly VITE_RELEASE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
