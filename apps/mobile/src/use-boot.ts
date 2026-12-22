import { Actions, StreamRegistry } from "@prism/client";
import { fetch as expoFetch } from "expo/fetch";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Services } from "@/app-context";
import type { PhoneSession } from "@/auth/session";
import { PRISM_URL } from "@/config";
import { type App, boot } from "@/data/boot";

export type BootState =
  | { status: "loading" }
  | { status: "signedOut"; signIn: () => Promise<boolean> }
  | { status: "ready"; services: Services }
  | { status: "failed"; retry: () => void };

/**
 * Who is signed in, and the workspace for them. Opens offline from secure storage; signing
 * out closes the workspace and deletes this account's database from the phone.
 */
export function useBoot(session: PhoneSession): BootState {
  const [state, setState] = useState<BootState>({ status: "loading" });
  const current = useRef<App | null>(null);

  const open = useCallback(async () => {
    setState({ status: "loading" });
    try {
      const account = await session.account();
      if (!account) {
        setState({
          status: "signedOut",
          signIn: async () => {
            const a = await session.signIn();
            if (a) await open();
            return a !== null;
          },
        });
        return;
      }
      const app = await boot(session, account);
      current.current = app;
      const signOut = async () => {
        await session.signOut();
      };
      setState({
        status: "ready",
        services: {
          app,
          actions: new Actions(app.workspace, account.deviceId),
          streams: new StreamRegistry({
            url: (runId) => `${PRISM_URL}/v1/runs/${runId}/events`,
            getToken: () => session.getToken(),
            onTokenRefused: () => session.invalidate(),
            // React Native's own fetch can't read a response as it arrives; Expo's can.
            fetchImpl: expoFetch as unknown as typeof fetch,
          }),
          signOut,
        },
      });
    } catch (err) {
      setState({ status: "failed", retry: () => void open() });
      current.current?.log.error("app.boot_failed", { err });
    }
  }, [session]);

  useEffect(() => {
    void open();
    return session.onSignedOut(() => {
      const app = current.current;
      current.current = null;
      void (async () => {
        if (app) {
          app.workspace.close();
          await app.db.wipe();
        }
        await open();
      })();
    });
  }, [session, open]);

  return state;
}
