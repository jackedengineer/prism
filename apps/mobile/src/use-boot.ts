import { AccountApi, Actions, StreamRegistry, Telemetry, Timings } from "@prism/client";
import { fetch as expoFetch } from "expo/fetch";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Platform } from "react-native";
import type { Services } from "@/app-context";
import type { PhoneSession, SignedOutReason } from "@/auth/session";
import { PRISM_URL } from "@/config";
import { type App, boot } from "@/data/boot";
import { reporter } from "@/observability";

let startRecorded = false;

export type BootState =
  | { status: "loading" }
  | { status: "signedOut"; signIn: () => Promise<boolean>; deleted: boolean }
  | { status: "ready"; services: Services }
  | { status: "failed"; retry: () => void };

/**
 * Who is signed in, and the workspace for them. Opens offline from secure storage; signing
 * out closes the workspace and deletes this account's database from the phone.
 */
export function useBoot(session: PhoneSession): BootState {
  const [state, setState] = useState<BootState>({ status: "loading" });
  const current = useRef<App | null>(null);
  const telemetry = useRef<Telemetry | null>(null);

  const open = useCallback(
    async (why?: SignedOutReason) => {
      setState({ status: "loading" });
      try {
        const account = await session.account();
        if (!account) {
          setState({
            status: "signedOut",
            deleted: why === "account_deleted",
            signIn: async () => {
              const a = await session.signIn();
              if (a) await open();
              return a !== null;
            },
          });
          return;
        }
        const app = await boot(session, account, reporter);
        // Signed out, or deleted elsewhere, while the database was opening.
        if (!(await session.account())) {
          app.workspace.close();
          await app.db.wipe();
          await open(why);
          return;
        }
        current.current = app;
        telemetry.current?.stop();
        const t = new Telemetry({
          url: `${PRISM_URL}/v1/telemetry`,
          getToken: () => session.getToken(),
          platform: Platform.OS === "ios" ? "ios" : "android",
        });
        telemetry.current = t;
        const timings = new Timings((name, value) => t.record(name, value));
        // Once per launch: process start until the first signed-in screen can be used.
        if (!startRecorded) {
          startRecorded = true;
          requestAnimationFrame(() => t.record("app_start_ms", performance.now()));
        }
        const accountApi = new AccountApi({ url: PRISM_URL, getToken: () => session.getToken() });
        setState({
          status: "ready",
          services: {
            app,
            actions: new Actions(app.workspace, account.deviceId, Date.now, timings),
            timings,
            streams: new StreamRegistry({
              url: (runId) => `${PRISM_URL}/v1/runs/${runId}/events`,
              getToken: () => session.getToken(),
              onTokenRefused: () => session.invalidate(),
              // React Native's own fetch can't read a response as it arrives; Expo's can.
              fetchImpl: expoFetch as unknown as typeof fetch,
            }),
            account: accountApi,
            signOut: () => session.signOut(),
            deleteAccount: async () => {
              await accountApi.deleteAccount();
              await session.accountDeleted();
            },
          },
        });
      } catch (err) {
        setState({ status: "failed", retry: () => void open() });
        reporter.capture(err, { event: "mobile.boot_failed" });
      }
    },
    [session],
  );

  // Leaving the app sends what is waiting; telemetry never retries (see Telemetry).
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "background") void telemetry.current?.flush();
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    void open();
    return session.onSignedOut((why) => {
      const app = current.current;
      current.current = null;
      void (async () => {
        if (app) {
          app.workspace.close();
          await app.db.wipe();
        }
        await open(why);
      })();
    });
  }, [session, open]);

  return state;
}
