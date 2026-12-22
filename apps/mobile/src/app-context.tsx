import type { Actions, StreamRegistry, Timings } from "@prism/client";
import { createContext, type ReactNode, useContext } from "react";
import type { App } from "@/data/boot";

/** Everything a signed-in screen uses. Made once per sign-in in the root layout. */
export interface Services {
  app: App;
  actions: Actions;
  streams: StreamRegistry;
  /** Echo and first-word timings for telemetry. */
  timings: Timings;
  signOut: () => Promise<void>;
}

const ServicesContext = createContext<Services | null>(null);

export function ServicesProvider(props: { services: Services; children: ReactNode }) {
  return (
    <ServicesContext.Provider value={props.services}>{props.children}</ServicesContext.Provider>
  );
}

export function useServices(): Services {
  const s = useContext(ServicesContext);
  if (!s) throw new Error("useServices outside a signed-in screen");
  return s;
}
