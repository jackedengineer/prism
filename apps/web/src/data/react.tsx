import type { LocalStore } from "@prism/sync";
import { createContext, type ReactNode, useContext, useEffect, useRef, useState } from "react";
import type { Rejection, TabSyncStatus, Workspace } from "./workspace";

const WorkspaceContext = createContext<Workspace | null>(null);

export function WorkspaceProvider(props: { workspace: Workspace; children: ReactNode }) {
  return (
    <WorkspaceContext.Provider value={props.workspace}>{props.children}</WorkspaceContext.Provider>
  );
}

export function useWorkspace(): Workspace {
  const ws = useContext(WorkspaceContext);
  if (!ws) throw new Error("useWorkspace outside WorkspaceProvider");
  return ws;
}

/**
 * Runs a read against the local database and runs it again whenever data changes, in this
 * tab or another. While a read is running, further changes collapse into one more read, so a
 * streaming answer can't queue a read per token. `undefined` until the first result.
 */
export function useLiveQuery<T>(
  read: (store: LocalStore) => Promise<T>,
  deps: readonly unknown[],
): T | undefined {
  const ws = useWorkspace();
  const [value, setValue] = useState<T | undefined>(undefined);
  const readRef = useRef(read);
  readRef.current = read;

  useEffect(() => {
    let alive = true;
    let running = false;
    let again = false;
    const run = async () => {
      if (running) {
        again = true;
        return;
      }
      running = true;
      try {
        do {
          again = false;
          const v = await readRef.current(ws.store);
          if (alive) setValue(v);
        } while (again && alive);
      } finally {
        running = false;
      }
    };
    void run();
    const off = ws.onChange(() => void run());
    return () => {
      alive = false;
      off();
    };
  }, [ws, ...deps]);

  return value;
}

export function useSyncStatus(): TabSyncStatus {
  const ws = useWorkspace();
  const [status, setStatus] = useState(ws.syncStatus);
  useEffect(() => {
    setStatus(ws.syncStatus);
    return ws.onStatus(setStatus);
  }, [ws]);
  return status;
}

/** Changes the server refused, newest last, until dismissed. */
export function useRejections(): { list: Rejection[]; dismiss: (opId: string) => void } {
  const ws = useWorkspace();
  const [list, setList] = useState<Rejection[]>([]);
  useEffect(
    () =>
      ws.onRejected((r) =>
        // The same refusal can reach a tab twice (its own client and the tab bus).
        setList((l) => (l.some((x) => x.op.opId === r.op.opId) ? l : [...l, r])),
      ),
    [ws],
  );
  return { list, dismiss: (opId) => setList((l) => l.filter((r) => r.op.opId !== opId)) };
}
