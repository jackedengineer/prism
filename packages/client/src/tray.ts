/**
 * The tray (ADR 0005): the one control at the foot of the screen. This file decides what it
 * is showing after each thing a person does; the web and phone apps only draw the result, so
 * they can't disagree about it. No platform APIs here.
 */

/** What a person can open in the tray. The composer is where it rests. */
export type TrayPanel = "compose" | "actions" | "models";
/** What the tray is showing. The status pill is never opened: it is there while an answer is written. */
export type TrayShape = TrayPanel | "status";

export interface TrayState {
  panel: TrayPanel;
  /** The answer whose actions are open, by run id. */
  selected: string | null;
  /** Why the model list is open: for the next message, or to answer `selected` again. */
  modelsFor: "next" | "retry" | null;
  /** The threads sheet. */
  sheet: boolean;
  /** An answer is being written at the end of this thread. */
  answering: boolean;
}

export const TRAY_AT_REST: TrayState = {
  panel: "compose",
  selected: null,
  modelsFor: null,
  sheet: false,
  answering: false,
};

export type TrayEvent =
  /** An answer was tapped. */
  | { type: "select"; runId: string }
  /** The model chip in the composer. */
  | { type: "models" }
  /** "Try another model" in an answer's actions. */
  | { type: "retry" }
  /** A panel's own Close. */
  | { type: "close" }
  /** Escape, Android's back button, a tap outside: closes the topmost thing. */
  | { type: "back" }
  /** A model was chosen. */
  | { type: "picked" }
  | { type: "sheet"; open: boolean }
  /** An answer started or ended at the end of the thread. */
  | { type: "answering"; on: boolean }
  /** The thread on screen changed. */
  | { type: "left" };

export function trayShape(s: TrayState): TrayShape {
  return s.answering ? "status" : s.panel;
}

const REST = { panel: "compose", selected: null, modelsFor: null } as const;

function atRest(s: TrayState): boolean {
  return s.panel === "compose" && s.selected === null && s.modelsFor === null;
}

/** One step out of whatever panel is open. */
function stepOut(s: TrayState): TrayState {
  if (s.panel === "models" && s.modelsFor === "retry" && s.selected !== null) {
    return { ...s, panel: "actions", modelsFor: null };
  }
  return atRest(s) ? s : { ...s, ...REST };
}

/** Returns the same object when nothing changed, so callers can tell (and nothing redraws). */
export function trayReducer(s: TrayState, e: TrayEvent): TrayState {
  switch (e.type) {
    case "select":
      if (s.answering) return s;
      if (s.panel === "actions" && s.selected === e.runId) return { ...s, ...REST };
      return { ...s, panel: "actions", selected: e.runId, modelsFor: null };
    case "models":
      return s.answering ? s : { ...s, panel: "models", selected: null, modelsFor: "next" };
    case "retry":
      if (s.answering || s.panel !== "actions" || s.selected === null) return s;
      return { ...s, panel: "models", modelsFor: "retry" };
    case "close":
      return stepOut(s);
    case "back":
      if (s.sheet) return { ...s, sheet: false };
      return s.answering ? s : stepOut(s);
    case "picked":
      return atRest(s) ? s : { ...s, ...REST };
    case "sheet":
      if (s.sheet === e.open) return s;
      return e.open ? { ...s, ...REST, sheet: true } : { ...s, sheet: false };
    case "answering":
      if (s.answering === e.on) return s;
      return e.on ? { ...s, ...REST, answering: true } : { ...s, answering: false };
    case "left":
      return atRest(s) && !s.sheet ? s : { ...s, ...REST, sheet: false };
  }
}

/** Where an answer at the end of the thread has got to. */
export type AnswerPhase = "unsent" | "starting" | "thinking" | "writing";

export function countWords(text: string): number {
  const t = text.trim();
  return t === "" ? 0 : t.split(/\s+/).length;
}

const COUNT = new Intl.NumberFormat("en-US");

/** The status pill's words. `model` is the model's short name. */
export function statusLabel(p: { model: string; phase: AnswerPhase; words: number }): string {
  switch (p.phase) {
    case "unsent":
      return "Waiting to send";
    case "starting":
    case "thinking":
      return `${p.model} is thinking`;
    case "writing":
      return `Writing · ${COUNT.format(p.words)} ${p.words === 1 ? "word" : "words"}`;
  }
}

/**
 * Whether the threads sheet ends up open when a finger lets go of it. A flick decides
 * whichever way it was going; otherwise a quarter of the way from where it started does.
 * `progress` is 0 closed, 1 open. `velocity` is the finger's, in px per ms, downward positive.
 * `flick` and `settle` come from the tokens (motion.gesture).
 */
export function sheetRelease(p: {
  wasOpen: boolean;
  progress: number;
  velocity: number;
  flick: number;
  settle: number;
}): boolean {
  if (p.velocity > p.flick) return false;
  if (p.velocity < -p.flick) return true;
  return p.wasOpen ? 1 - p.progress < p.settle : p.progress > p.settle;
}
