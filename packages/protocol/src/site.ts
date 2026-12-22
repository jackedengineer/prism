/** Facts about Prism that the server, both apps and the website must agree on. */

/** Published for help, privacy questions and deletion requests. */
export const SUPPORT_EMAIL = "trainwithchirag@gmail.com";

/** Public pages, on the same host as the app. The stores link to these: don't move them. */
export const PAGES = {
  privacy: "/privacy",
  terms: "/terms",
  support: "/support",
  deleteAccount: "/delete-account",
} as const;

/** The Android app's id in Google Play. Fixed for good once published. */
export const ANDROID_PACKAGE = "dev.jacked.prism";
