import type { Allowance } from "@prism/protocol";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useApp } from "../app-context";
import { allowanceView } from "../data/allowance";

interface AllowanceState {
  /** Null until it has been read once. */
  today: Allowance | null;
  /** The last read failed, and there is nothing older to show. */
  unreachable: boolean;
  /** Reads it again: after an answer ends, when the tab is looked at again, when the day ends. */
  refresh: () => void;
}

const AllowanceContext = createContext<AllowanceState | null>(null);

/**
 * Today's spending against the day's limit (ADR 0006, decision 19). It is the server's count,
 * read when it could have changed, never added up here: answers from the phone count too.
 */
export function AllowanceProvider(props: { children: ReactNode }) {
  const { account, workspaceId, log } = useApp();
  const [today, setToday] = useState<Allowance | null>(null);
  const [unreachable, setUnreachable] = useState(false);
  const reading = useRef(false);

  const refresh = useCallback(() => {
    if (reading.current) return;
    reading.current = true;
    const started = performance.now();
    account
      .allowance(workspaceId)
      .then(
        (read) => {
          setToday(read);
          setUnreachable(false);
        },
        (err: unknown) => {
          setUnreachable(true);
          log.warn("allowance.read_failed", { err, ms: Math.round(performance.now() - started) });
        },
      )
      .finally(() => {
        reading.current = false;
      });
  }, [account, workspaceId, log]);

  useEffect(() => {
    refresh();
    const looked = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", looked);
    return () => document.removeEventListener("visibilitychange", looked);
  }, [refresh]);

  // A new day: read it then, so "used up" doesn't outlast the day it was true for.
  const resetsAt = today?.resetsAt;
  useEffect(() => {
    if (resetsAt === undefined) return;
    const wait = resetsAt - Date.now() + 1_000;
    if (wait <= 0 || wait > 2 ** 31 - 1) return;
    const timer = setTimeout(refresh, wait);
    return () => clearTimeout(timer);
  }, [resetsAt, refresh]);

  const value = useMemo(() => ({ today, unreachable, refresh }), [today, unreachable, refresh]);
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
