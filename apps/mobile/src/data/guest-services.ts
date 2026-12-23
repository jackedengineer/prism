import {
  AccountApi,
  Actions,
  emptyDb,
  openGuestWorkspace,
  StreamRegistry,
  Timings,
} from "@prism/client";
import { consoleSink, createLogger, type ErrorReporter, type Logger } from "@prism/observability";
import type { Services } from "@/app-context";
import type { PhoneSession } from "@/auth/session";
import { PRISM_URL } from "@/config";

const NOBODY = "00000000-0000-0000-0000-000000000000";
const nobody = () => Promise.reject(new Error("nobody is signed in"));

/**
 * What the screens use while nobody is signed in (ADR 0007, decision 1): the same parts as
 * for an account, over a workspace that holds nothing and never connects. Nothing here can
 * reach the server: every call that would need a token fails before it is made.
 */
export async function guestServices(
  with_: { session?: PhoneSession; reporter?: ErrorReporter; log?: Logger } = {},
): Promise<Services> {
  const log =
    with_.log ??
    createLogger({
      service: "mobile",
      sink: consoleSink,
      level: "warn",
      ...(with_.reporter ? { reporter: with_.reporter } : {}),
    });
  const workspace = await openGuestWorkspace(log);
  const timings = new Timings(() => {});
  return {
    app: {
      workspace,
      account: { userId: NOBODY, deviceId: NOBODY, workspaceId: NOBODY },
      session: with_.session ?? ({} as PhoneSession),
      db: { ...emptyDb, close: async () => {}, wipe: async () => {} },
      log,
    },
    actions: new Actions(workspace, NOBODY, Date.now, timings),
    timings,
    streams: new StreamRegistry({
      url: (runId) => `${PRISM_URL}/v1/runs/${runId}/events`,
      getToken: nobody,
    }),
    account: new AccountApi({ url: PRISM_URL, getToken: nobody }),
    signOut: async () => {},
    deleteAccount: nobody,
  };
}
