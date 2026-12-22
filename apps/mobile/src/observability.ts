import { BufferedReporter, keepBreadcrumb, scrubEvent } from "@prism/observability";
import * as Sentry from "@sentry/react-native";
import Constants from "expo-constants";

/**
 * Errors from the very start of the app. Without a DSN nothing is attached or sent. Same
 * rules as the web: errors only (no tracing, replays, screenshots or profiling), and nothing
 * anyone wrote or any credential leaves the phone (scrubEvent, CONSTRAINTS.md).
 */
export const reporter = new BufferedReporter();

const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN;
const environment = process.env.EXPO_PUBLIC_PRISM_ENV ?? (__DEV__ ? "development" : "staging");

export function startErrorReporting(): void {
  if (!dsn) return;
  Sentry.init({
    dsn,
    environment,
    release: `prism-mobile@${Constants.expoConfig?.version ?? "0"}`,
    sendDefaultPii: false,
    tracesSampleRate: 0,
    attachScreenshot: false,
    attachViewHierarchy: false,
    enableCaptureFailedRequests: false,
    beforeSend: (event) => scrubEvent(event),
    beforeBreadcrumb: (b) => (keepBreadcrumb(b) ? b : null),
  });
  reporter.attach({
    capture(err, context = {}) {
      const tags: Record<string, string> = {};
      for (const k of ["event", "service", "code", "status"]) {
        const v = context[k];
        if (typeof v === "string") tags[k] = v;
      }
      Sentry.captureException(err, { tags, extra: context });
    },
  });
}

/** Wraps the root component so Sentry sees render crashes too (a no-op without a DSN). */
export function withErrorReporting(c: () => React.ReactNode): () => React.ReactNode {
  return dsn ? (Sentry.wrap(c) as () => React.ReactNode) : c;
}
