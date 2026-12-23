import type { AccountApi, Actions, StreamRegistry, Timings } from "@prism/client";
import type { Logger } from "@prism/observability";
import { createContext, type ReactNode, useContext } from "react";

export interface AppServices {
  actions: Actions;
  streams: StreamRegistry;
  account: AccountApi;
  /** The account this page is for. */
  userId: string;
  deviceId: string;
  workspaceId: string;
  log: Logger;
  timings: Timings;
  signOut: () => Promise<void>;
  /** Deletes the account for good, then this browser's copy. Throws if it wasn't deleted. */
  deleteAccount: () => Promise<void>;
}

const AppContext = createContext<AppServices | null>(null);

export function AppProvider(props: { services: AppServices; children: ReactNode }) {
  return <AppContext.Provider value={props.services}>{props.children}</AppContext.Provider>;
}

export function useApp(): AppServices {
  const s = useContext(AppContext);
  if (!s) throw new Error("useApp outside AppProvider");
  return s;
}
