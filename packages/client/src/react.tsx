import type { Company, CompanyId } from "@prism/models";
import type { Allowance } from "@prism/protocol";
import type { LocalStore } from "@prism/sync";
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
import type { Actions } from "./actions";
import { type AnswerOptions, answerOptions, mustAllow } from "./answer-options";
import { toggleCompared } from "./compare";
import { draftReducer, emptyBox } from "./draft";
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

/** What the permission screen needs, drawn by each app in its own way. */
export interface PermissionRequest {
  company: Company;
  /** The model that was about to answer. */
  modelId: string;
  /** Called once with the person's choice. Closing the screen in any way means no. */
  answer: (yes: boolean) => void;
}

export interface Answering {
  /** Undefined only until the first read from this device. */
  options: AnswerOptions | undefined;
  /**
   * The model a message may go to now, after asking for permission if its company needs it, or
   * null if the person said no. Every action that starts an answer goes through here, so
   * nothing can be sent to a company they haven't allowed (brief A7). Without an argument it
   * is the chosen model.
   */
  permittedModel: (modelId?: string) => Promise<string | null>;
  /**
   * The models the next message goes to: the chosen one, or every one chosen to answer at
   * once, after asking for permission for each company among them. Null if the person said no
   * to any: then nothing is sent.
   */
  permittedModels: () => Promise<readonly string[] | null>;
  /** Chooses the model for the next messages, on every device. */
  chooseModel: (modelId: string) => Promise<void>;
  /**
   * Ticks a model on or off among those every next message goes to at once; null turns asking
   * several on or off. Each press works on the choice as the one before left it, however fast
   * they come. Fewer than two ticked is one model again: the one left.
   */
  toggleCompare: (modelId: string | null) => Promise<void>;
  /** Takes permission back: nothing goes to the company until the person says yes again. */
  disallowCompany: (id: CompanyId) => Promise<void>;
}

/** How long a first message waits for the server's list of models. */
const MODEL_LIST_WAIT_MS = 3_000;

const AnsweringContext = createContext<Answering | null>(null);

export function AnsweringProvider(props: {
  actions: Actions;
  renderRequest: (r: PermissionRequest) => ReactNode;
  children: ReactNode;
}) {
  const ws = useWorkspace();
  const { actions } = props;
  const options = useLiveQuery(answerOptions, []);
  // What is on screen, so sending doesn't wait for a read. A choice made here counts at once,
  // before the screen has caught up with it. The server checks again.
  const current = useRef<AnswerOptions | undefined>(undefined);
  const changing = useRef<Promise<void>>(Promise.resolve());
  const awaitingList = useRef<(() => void)[]>([]);
  useEffect(() => {
    if (!options) return;
    current.current = options;
    if (options.models) for (const go of awaitingList.current.splice(0)) go();
  }, [options]);
  const [request, setRequest] = useState<PermissionRequest | null>(null);
  const open = useRef<PermissionRequest | null>(null);

  const change = useCallback(
    (work: Promise<void>) => {
      const saved = work.then(async () => {
        current.current = await answerOptions(ws.store);
      });
      changing.current = saved.catch(() => {}); // whoever made the change reports the failure
      return saved;
    },
    [ws],
  );

  const permittedModel = useCallback(
    async (modelId?: string) => {
      await changing.current;
      let now = current.current ?? (await answerOptions(ws.store));
      if (!now.models) {
        // Just signed in: the server says what it can answer with as soon as it connects. Without
        // that we'd ask about a company it may not even use. Offline, we go on without it.
        await new Promise<void>((go) => {
          awaitingList.current.push(go);
          setTimeout(go, MODEL_LIST_WAIT_MS);
        });
        now = current.current ?? now;
      }
      const wanted = modelId ?? now.modelId;
      const company = mustAllow(now, wanted);
      if (!company) return wanted;
      open.current?.answer(false); // one question at a time
      const yes = await new Promise<boolean>((resolve) => {
        const r: PermissionRequest = {
          company,
          modelId: wanted,
          answer: (y) => {
            if (open.current !== r) return;
            open.current = null;
            setRequest(null);
            resolve(y);
          },
        };
        open.current = r;
        setRequest(r);
      });
      if (!yes) return null;
      await change(actions.allowCompany(company.id));
      return wanted;
    },
    [ws, actions, change],
  );

  const permittedModels = useCallback(async () => {
    await changing.current;
    const before = current.current ?? (await answerOptions(ws.store));
    if (before.compare.length < 2) {
      const one = await permittedModel();
      return one ? [one] : null;
    }
    for (const id of before.compare) if (!(await permittedModel(id))) return null;
    // The server's list may have arrived while we asked: only what it still offers.
    const offered = (current.current ?? before).models;
    const ids = offered
      ? before.compare.filter((id) => offered.some((m) => m.id === id))
      : before.compare;
    return ids.length > 0 ? ids : null;
  }, [ws, permittedModel]);

  const toggleCompare = useCallback(
    (modelId: string | null) =>
      change(
        changing.current.then(async () => {
          const now = current.current ?? (await answerOptions(ws.store));
          const next = toggleCompared(now, modelId);
          await actions.chooseCompare(next);
          const left = now.compare.find((id) => id !== modelId);
          if (modelId && next.length === 0 && left) await actions.chooseModel(left);
        }),
      ),
    [ws, actions, change],
  );

  const value = useMemo(
    () => ({
      options,
      permittedModel,
      permittedModels,
      toggleCompare,
      chooseModel: (id: string) => change(actions.chooseModel(id)),
      disallowCompany: (id: CompanyId) => change(actions.disallowCompany(id)),
    }),
    [options, permittedModel, permittedModels, toggleCompare, change, actions],
  );
  return (
    <AnsweringContext.Provider value={value}>
      {props.children}
      {request && props.renderRequest(request)}
    </AnsweringContext.Provider>
  );
}

export function useAnswering(): Answering {
  const a = useContext(AnsweringContext);
  if (!a) throw new Error("useAnswering outside AnsweringProvider");
  return a;
}

const DRAFT_SAVE_MS = 1_000;

/**
 * The message box's text, kept as this device's draft. Loads the saved draft, takes a newer
 * one (such as a withdrawn message) only while the box is empty and untouched, never replaces
 * what is being typed (architecture §8), and saves a second after typing stops. The box may
 * stay on screen while the thread under it changes: each thread has its own text, and what
 * was typed is saved on the way out. The rules are in draft.ts.
 */
export function useDraft(
  threadId: string | null,
  deviceId: string,
  save: (threadId: string | null, text: string) => Promise<void>,
): { text: string; setText: (t: string) => void; clear: () => void } {
  const draftKey = threadId ?? "new";
  const saved = useLiveQuery(
    (store) =>
      store
        .read((tx) =>
          tx.all<{ text: string }>(
            "SELECT text FROM drafts WHERE thread_key = ? AND device_id = ?",
            [draftKey, deviceId],
          ),
        )
        // With its thread: a read can finish after the thread on screen has changed.
        .then((rows) => ({ key: draftKey, text: rows[0]?.text ?? "" })),
    [draftKey, deviceId],
  );
  const [stored, setBox] = useState(() => emptyBox(draftKey));
  // Another thread is on screen: its box starts empty, in this same render.
  const box = draftReducer(stored, { type: "opened", key: draftKey });
  if (box !== stored) setBox(box);

  useEffect(() => {
    if (saved) setBox((b) => draftReducer(b, { type: "read", key: saved.key, text: saved.text }));
  }, [saved]);

  const saveRef = useRef(save);
  saveRef.current = save;
  /** Typed and not yet saved, with the thread it was typed in. */
  const pending = useRef<{ key: string; threadId: string | null; text: string } | null>(null);

  // A second after typing stops.
  useEffect(() => {
    if (!box.unsaved) return;
    const { key, text } = box;
    const t = setTimeout(() => {
      pending.current = null;
      setBox((b) => (b.key === key ? draftReducer(b, { type: "saved" }) : b));
      void saveRef.current(threadId, text);
    }, DRAFT_SAVE_MS);
    return () => clearTimeout(t);
  }, [box, threadId]);

  // Leaving a thread sooner than that: its text is saved now, so it is there on coming back.
  const shown = useRef(draftKey);
  useEffect(() => {
    if (shown.current === draftKey) return;
    shown.current = draftKey;
    const left = pending.current;
    if (!left || left.key === draftKey) return;
    pending.current = null;
    void saveRef.current(left.threadId, left.text);
  }, [draftKey]);

  const setText = useCallback(
    (text: string) => {
      pending.current = { key: draftKey, threadId, text };
      setBox((b) =>
        draftReducer(draftReducer(b, { type: "opened", key: draftKey }), { type: "typed", text }),
      );
    },
    [draftKey, threadId],
  );
  /** After sending: the send itself deletes the saved draft. */
  const clear = useCallback(() => {
    pending.current = null;
    setBox((b) => draftReducer(b, { type: "sent" }));
  }, []);

  return { text: box.text, setText, clear };
}

/** Today's allowance as it was last read. */
export interface AllowanceState {
  /** Null until it has been read once. */
  today: Allowance | null;
  /** The last read failed, and there is nothing older to show. */
  unreachable: boolean;
  /** Reads it again: after an answer ends, when the app is looked at again, when the day ends. */
  refresh: () => void;
}

/**
 * Today's use of the day's allowance (ADR 0006, decision 19). It is the server's count, read
 * when it could have changed and never added up on the device: answers from the user's other
 * devices count too. Each app says how to read it and how it knows it is being looked at again.
 */
export function useAllowanceRead(how: {
  read: () => Promise<Allowance>;
  /** Calls `again` each time the app comes back into view. Returns how to stop. */
  onLooked: (again: () => void) => () => void;
  /** A read failed, after this many milliseconds. For the log; never shown. */
  onFailed: (err: unknown, ms: number) => void;
}): AllowanceState {
  const [today, setToday] = useState<Allowance | null>(null);
  const [unreachable, setUnreachable] = useState(false);
  const reading = useRef(false);
  const latest = useRef(how);
  latest.current = how;

  const refresh = useCallback(() => {
    if (reading.current) return;
    reading.current = true;
    const started = performance.now();
    // A read that throws before it starts is a failed read too, not a crash of the screen.
    new Promise<Allowance>((resolve) => resolve(latest.current.read()))
      .then(
        (read) => {
          setToday(read);
          setUnreachable(false);
        },
        (err: unknown) => {
          setUnreachable(true);
          latest.current.onFailed(err, Math.round(performance.now() - started));
        },
      )
      .finally(() => {
        reading.current = false;
      });
  }, []);

  useEffect(() => {
    refresh();
    return latest.current.onLooked(refresh);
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

  return useMemo(() => ({ today, unreachable, refresh }), [today, unreachable, refresh]);
}
