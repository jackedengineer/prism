import type { LocalStore } from "@prism/sync";
import { createContext, type ReactNode, useContext, useEffect, useRef, useState } from "react";
import { liveRead } from "./live-read";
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
    const trigger = liveRead(() => readRef.current(ws.store), {
      value: (v) => setValue(() => v),
      // Keep showing the last result; the next change reads again.
      error: (err) => ws.reportReadFailure(err),
      alive: () => alive,
    });
    trigger();
    const off = ws.onChange(trigger);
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

const DRAFT_SAVE_MS = 1_000;

/**
 * The message box's text, kept as this device's draft. Loads the saved draft, takes a newer
 * one (such as a withdrawn message) only while the box is empty and untouched, never replaces
 * what is being typed (architecture §8), and saves a second after typing stops.
 */
export function useDraft(
  threadId: string | null,
  deviceId: string,
  save: (threadId: string | null, text: string) => Promise<void>,
): { text: string; setText: (t: string) => void; clear: () => void } {
  const draftKey = threadId ?? "new";
  const saved = useLiveQuery(
    (store) =>
      store.read((tx) =>
        tx.all<{ text: string }>("SELECT text FROM drafts WHERE thread_key = ? AND device_id = ?", [
          draftKey,
          deviceId,
        ]),
      ),
    [draftKey, deviceId],
  );
  const [text, setTextState] = useState("");
  const dirty = useRef(false);
  const loaded = useRef<string | null>(null);

  useEffect(() => {
    if (saved === undefined) return;
    const draft = saved[0]?.text ?? "";
    if (loaded.current !== draftKey) {
      loaded.current = draftKey;
      if (!dirty.current) setTextState(draft);
    } else if (!dirty.current && text === "" && draft !== "") {
      setTextState(draft);
    }
  }, [saved, draftKey, text]);

  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => {
    if (!dirty.current) return;
    const t = setTimeout(() => {
      dirty.current = false;
      void saveRef.current(threadId, text);
    }, DRAFT_SAVE_MS);
    return () => clearTimeout(t);
  }, [text, threadId]);

  return {
    text,
    setText: (t) => {
      dirty.current = true;
      setTextState(t);
    },
    /** After sending: the send itself deletes the saved draft. */
    clear: () => {
      dirty.current = false;
      setTextState("");
    },
  };
}
