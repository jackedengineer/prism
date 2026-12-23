import {
  AccountApi,
  Actions,
  StreamRegistry,
  Telemetry,
  Timings,
  type Workspace,
} from "@prism/client";
import { fetch as expoFetch } from "expo/fetch";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Platform } from "react-native";
import type { Services } from "@/app-context";
import type { PhoneSession, SignedOutReason } from "@/auth/session";
import { PRISM_URL } from "@/config";
import { removeAccountDb } from "@/data/account-db";
import { type App, boot } from "@/data/boot";
import { expoFiles } from "@/data/expo-files";
import { guestServices } from "@/data/guest-services";
import type { Guest } from "@/guest";
import { reporter } from "@/observability";

let startRecorded = false;

export type BootState =
  | { status: "loading" }
  | {
      status: "signedOut";
      /** The same parts as for an account, over a workspace that holds nothing. */
      services: Services;
      /** True once signed in and the account is open; false if they closed the page. */
      signIn: () => Promise<boolean>;
      note: Guest["note"];
    }
  | { status: "ready"; services: Services }
  | { status: "failed"; retry: () => void };

/**
 * Who is signed in, and the workspace for them. Opens offline from secure storage; signing
 * out closes the workspace and deletes this account's database from the phone. With nobody
 * signed in the app still opens, over a workspace that holds nothing (ADR 0007, decision 1).
 *
 * "loading" is only for the start of the app. Signing in and out go from one set of screens
 * to the other with nothing in between: the screens that are up stay up until the next are ready.
 */
export function useBoot(session: PhoneSession): BootState {
  const [state, setState] = useState<BootState>({ status: "loading" });
  const current = useRef<App | null>(null);
  /** The empty workspace the screens read while nobody is signed in. */
  const nobody = useRef<Workspace | null>(null);
  const telemetry = useRef<Telemetry | null>(null);

  /** Closes a workspace and deletes its data. A failure is tried again at the next start. */
  const leave = useCallback(
    async (app: App) => {
      app.workspace.close();
      await session
        .erase(app.account.userId, () => app.db.wipe())
        .catch((err: unknown) => reporter.capture(err, { event: "mobile.wipe_failed" }));
    },
    [session],
  );

  const open = useCallback(
    async (why?: SignedOutReason, started = false) => {
      if (!started) setState({ status: "loading" });
      try {
        const left = await session.unerased();
        if (left) {
          await session
            .erase(left, () => removeAccountDb(left, expoFiles))
            .catch((err: unknown) => reporter.capture(err, { event: "mobile.wipe_failed" }));
        }
        const account = await session.account();
        if (!account) {
          const services = await guestServices({ session, reporter });
          nobody.current?.close();
          nobody.current = services.app.workspace;
          setState({
            status: "signedOut",
            services,
            note: why === "account_deleted" ? "deleted" : why === "signed_out" ? "signedOut" : null,
            signIn: async () => {
              const a = await session.signIn();
              if (a) await open(undefined, true);
              return a !== null;
            },
          });
          return;
        }
        const app = await boot(session, account, reporter);
        // Signed out, or deleted elsewhere, while the database was opening.
        if (!(await session.account())) {
          await leave(app);
          await open(why, started);
          return;
        }
        current.current = app;
        nobody.current?.close();
        nobody.current = null;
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
              await accountApi.deleteAccount(account.userId);
              await session.accountDeleted();
            },
          },
        });
      } catch (err) {
        setState({ status: "failed", retry: () => void open() });
        reporter.capture(err, { event: "mobile.boot_failed" });
      }
    },
    [session, leave],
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
      telemetry.current?.stop();
      telemetry.current = null;
      void (async () => {
        if (app) await leave(app);
        await open(why, true);
      })();
    });
  }, [session, open, leave]);

  return state;
}
