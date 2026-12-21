import type { Logger } from "@prism/observability";
import { createContext, type ReactNode, useContext } from "react";
import type { Actions } from "./data/actions";
import type { StreamRegistry } from "./data/stream";
import type { Timings } from "./data/timings";

export interface AppServices {
  actions: Actions;
  streams: StreamRegistry;
  deviceId: string;
  log: Logger;
  timings: Timings;
  signOut: () => Promise<void>;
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
