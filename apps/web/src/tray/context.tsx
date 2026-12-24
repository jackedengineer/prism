import { TRAY_AT_REST, type TrayEvent, type TrayState, trayReducer } from "@prism/client";
import type { RunStatus } from "@prism/protocol";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import { Flights } from "./flights";

/** The answer being written at the end of the thread on screen. */
export interface LiveAnswer {
  runId: string | undefined;
  /** Unknown for a moment after sending, until the thread has been read. */
  modelId: string | undefined;
  /** The server has the request. False while the message waits to send. */
  sent: boolean;
  status: RunStatus | null;
  /** Several models are answering the same question: how many, and how many have ended. */
  compare?: { total: number; ended: number };
}

/** What the tray's actions do to one answer. */
export interface AnswerHandle {
  text: string;
  /** What it answers, shown when it is reported. */
  question: string;
  /** Only an answer the server has saved can be reported: the report quotes the server's copy. */
  canReport: boolean;
  /**
   * Asks a model the same question, only at the thread's open end. One that has answered it
   * answers again in place of its answer; another's answer goes beside the ones there.
   */
  retry?: (modelId: string) => Promise<void>;
  /** The models that have answered the question, or are answering it. */
  models: readonly string[];
}

/** What the screen behind the tray gives it. */
export interface TrayScreen {
  /** null on Home, where sending starts a thread. */
  threadId: string | null;
  /** The screen can take a message. False for the moment a thread is still being read. */
  ready: boolean;
  /** Sends to one model, or to several at once. */
  send: (text: string, models: readonly string[]) => Promise<void>;
  /** The model whose answer the next message replies to, where several answered. */
  replyTo?: string | undefined;
  live: LiveAnswer | null;
  stop: () => void;
  answer: (runId: string) => AnswerHandle | null;
}

interface TrayHost {
  state: TrayState;
  dispatch: (e: TrayEvent) => void;
  screen: TrayScreen | null;
  setScreen: (s: TrayScreen | null, was?: TrayScreen) => void;
  flights: Flights;
  /** Puts words into the composer, as if typed. `from` is what was pressed. */
  fill: (text: string, from: HTMLElement) => void;
  /** The composer says how it takes words. */
  onFill: (take: ((text: string, from: HTMLElement) => void) | null) => void;
}

const TrayContext = createContext<TrayHost | null>(null);

export function TrayProvider(props: { children: ReactNode }) {
  const [state, dispatch] = useReducer(trayReducer, TRAY_AT_REST);
  const [screen, setScreenState] = useState<TrayScreen | null>(null);
  const [flights] = useState(() => new Flights());
  const take = useRef<((text: string, from: HTMLElement) => void) | null>(null);

  const setScreen = useCallback((s: TrayScreen | null, was?: TrayScreen) => {
    // A screen that is leaving only clears itself, so it can't clear the one that replaced it.
    setScreenState((current) => (s === null && was && current !== was ? current : s));
  }, []);
  const fill = useCallback((text: string, from: HTMLElement) => take.current?.(text, from), []);
  const onFill = useCallback((fn: ((text: string, from: HTMLElement) => void) | null) => {
    take.current = fn;
  }, []);

  const host = useMemo<TrayHost>(
    () => ({ state, dispatch, screen, setScreen, flights, fill, onFill }),
    [state, screen, setScreen, flights, fill, onFill],
  );
  return <TrayContext.Provider value={host}>{props.children}</TrayContext.Provider>;
}

export function useTray(): TrayHost {
  const host = useContext(TrayContext);
  if (!host) throw new Error("useTray outside TrayProvider");
  return host;
}

/**
 * Tells the tray what the screen on show needs from it, or, with null, that this screen has
 * nothing to ask (the tray puts itself away). Before paint, so the tray changes in the same
 * frame as the screen.
 */
export function useTrayScreen(screen: TrayScreen | null): void {
  const { setScreen } = useTray();
  useLayoutEffect(() => {
    if (!screen) return;
    setScreen(screen);
    return () => setScreen(null, screen);
  }, [screen, setScreen]);
}
