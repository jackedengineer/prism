/**
 * The message box's text, as this device's draft for one thread (architecture §8). This file
 * decides what the box holds after each thing that can happen to it; the hook in react.tsx
 * reads and saves. What is being typed is never replaced.
 */

export interface DraftBox {
  /** The thread the box belongs to, or "new". */
  key: string;
  text: string;
  /** Typed in since this box was opened or its message was sent. */
  edited: boolean;
  /** Typed and not yet saved. */
  unsaved: boolean;
  /** The saved draft has been read once. */
  loaded: boolean;
}

export const emptyBox = (key: string): DraftBox => ({
  key,
  text: "",
  edited: false,
  unsaved: false,
  loaded: false,
});

export type DraftEvent =
  /** The thread on screen. */
  | { type: "opened"; key: string }
  | { type: "typed"; text: string }
  /** The saved draft was read. It can arrive late, and for a thread no longer on screen. */
  | { type: "read"; key: string; text: string }
  /** What was typed has been handed over to be saved. */
  | { type: "saved" }
  | { type: "sent" };

/** Returns the same object when nothing changed. */
export function draftReducer(box: DraftBox, e: DraftEvent): DraftBox {
  switch (e.type) {
    case "opened":
      return e.key === box.key ? box : emptyBox(e.key);
    case "typed":
      return { ...box, text: e.text, edited: true, unsaved: true };
    case "read": {
      if (e.key !== box.key) return box;
      if (!box.loaded) {
        // The first read fills the box, unless someone got there first.
        const text = box.edited ? box.text : e.text;
        return { ...box, loaded: true, text };
      }
      // Later, a newer draft (a withdrawn message) is taken only into an empty, saved box.
      const free = !box.unsaved && box.text === "" && e.text !== "";
      return free ? { ...box, text: e.text } : box;
    }
    case "saved":
      return box.unsaved ? { ...box, unsaved: false } : box;
    case "sent":
      return { ...box, text: "", edited: false, unsaved: false };
  }
}
