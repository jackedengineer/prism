import { allowanceView } from "@prism/client";
import { type AllowanceState, useAllowanceRead } from "@prism/client/react";
import { createContext, type ReactNode, useContext } from "react";
import { useApp } from "../app-context";

const AllowanceContext = createContext<AllowanceState | null>(null);

/** The tab is looked at again. */
function onLooked(again: () => void): () => void {
  const looked = () => document.visibilityState === "visible" && again();
  document.addEventListener("visibilitychange", looked);
  return () => document.removeEventListener("visibilitychange", looked);
}

/** Today's allowance for everything in the shell, read by the shared hook (ADR 0006, decision 19). */
export function AllowanceProvider(props: { children: ReactNode }) {
  const { account, workspaceId, log } = useApp();
  const value = useAllowanceRead({
    read: () => account.allowance(workspaceId),
    onLooked,
    onFailed: (err, ms) => log.warn("allowance.read_failed", { err, ms }),
  });
  return <AllowanceContext.Provider value={value}>{props.children}</AllowanceContext.Provider>;
}

/** Null for someone who isn't signed in: nothing is counted for them. */
export function useAllowance(): AllowanceState | null {
  return useContext(AllowanceContext);
}

/**
 * Beside the message box: what is left once most of the day's allowance is used, and when it
 * is used up, that it is and when to come back. The message box is never locked: what was
 * typed stays, and the server is the one that decides.
 */
export function AllowanceNote() {
  const today = useAllowance()?.today;
  if (!today) return null;
  const view = allowanceView(today, Date.now());
  if (!view.note) return null;
  return view.state === "out" ? (
    <p className="ai-note limit-note" data-out="" role="status">
      {view.note}
    </p>
  ) : (
    <p className="ai-note limit-note">{view.note}</p>
  );
}
