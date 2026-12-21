import { useSyncExternalStore } from "react";

/** Follows a CSS media query. */
export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const m = window.matchMedia(query);
      m.addEventListener("change", onChange);
      return () => m.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
  );
}

/** Below this the web app uses the phone layout (brief §14). */
export const NARROW = "(max-width: 759px)";
