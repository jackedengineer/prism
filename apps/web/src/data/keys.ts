/** What a key press in a thread should do. Pure, so every rule is tested (notes: Web keys). */
export type KeyAction =
  | { type: "select"; index: number }
  | { type: "copy" }
  | { type: "stop" }
  | { type: "clearTextSelection" };

export interface KeyInput {
  key: string;
  /** Cmd on a Mac, Ctrl elsewhere. */
  mod: boolean;
  shift: boolean;
  alt: boolean;
  /** Focus is in a text field: letters belong to the field. */
  inField: boolean;
  hasTextSelection: boolean;
  /** Index of the selected message, if any. */
  selected: number | null;
  /** Messages in the thread, in reading order. */
  count: number;
  answering: boolean;
}

export function threadKey(k: KeyInput): KeyAction | null {
  if (k.mod && k.key === ".") return k.answering ? { type: "stop" } : null;

  if (k.key === "Escape") {
    if (k.inField) return k.answering ? { type: "stop" } : null;
    // One step at a time, in the documented order.
    if (k.hasTextSelection) return { type: "clearTextSelection" };
    if (k.answering) return { type: "stop" };
    return k.count > 0 ? { type: "select", index: k.count - 1 } : null;
  }

  // Letter keys: only outside fields, without modifiers, and only on a selected message.
  if (k.inField || k.mod || k.alt || k.shift || k.selected === null) return null;
  switch (k.key) {
    case "j":
      return { type: "select", index: Math.min(k.selected + 1, k.count - 1) };
    case "k":
      return { type: "select", index: Math.max(k.selected - 1, 0) };
    case "c":
      return { type: "copy" };
    default:
      return null;
  }
}
