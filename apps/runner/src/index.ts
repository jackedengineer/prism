import { RunObject as RunObjectBase, runnerFetch } from "@prism/api/run";
import { sentryOptions } from "@prism/api/telemetry";
import * as Sentry from "@sentry/cloudflare";

export const RunObject = Sentry.instrumentDurableObjectWithSentry(sentryOptions, RunObjectBase);

/** Nothing is served here: the API Worker reaches runs through the RUN binding. */
export default Sentry.withSentry(sentryOptions, { fetch: runnerFetch });
