import { carry, chipLabel, modelsToAsk } from "@prism/client";
import { useAnswering, useDraft } from "@prism/client/react";
import { modelInfo } from "@prism/models";
import { motion } from "@prism/tokens";
import {
  type KeyboardEvent,
  type Ref,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useApp } from "../app-context";
import { useGuest } from "../components/guest";
import { Icon } from "../components/icon";
import { useTray } from "./context";
import { coarsePointer, prefersReducedMotion } from "./input";

/** The text grows to this many lines, or 40% of the window if that is less; then it scrolls. */
const MAX_LINES = 8;
const GROW = `cubic-bezier(${motion.easing.grow.join(", ")})`;

/**
 * The tray at rest: the message box (brief A3), with the way to threads, the model, and Send.
 * One row while empty; the text takes its own row above the controls once there is some.
 * Enter sends and Shift+Enter adds a line, except on a touch keyboard, where Enter is a line
 * and Send sends. Drafts are saved a second after typing stops.
 */
export function ComposePanel(props: {
  ref: Ref<HTMLFormElement>;
  on: boolean;
  /** Threads are reached through the tray: the phone layout, or the sidebar hidden. */
  threadsInTray: boolean;
  /** Focus was in the message box when it was sent, so it goes back there afterwards. */
  onSent: (hadFocus: boolean) => void;
}) {
  const { actions, deviceId, log } = useApp();
  const { options, permittedModels } = useAnswering();
  const { screen, dispatch, flights, onFill } = useTray();
  const field = useRef<HTMLTextAreaElement>(null);
  const [sending, setSending] = useState(false);
  const [focused, setFocused] = useState(false);
  const guest = useGuest();
  const threadId = screen?.threadId ?? null;
  // Nobody signed in: there is nowhere to save a draft, so it is carried instead (below).
  const draft = useDraft(threadId, deviceId, (id, t) =>
    guest ? Promise.resolve() : actions.saveDraft(id, t),
  );
  const { text } = draft;
  useEffect(() => {
    if (guest) carry.keep(text);
  }, [guest, text]);
  // On a phone the box is one row until it is used. With a mouse it stays open, so clicking
  // around the page doesn't make it change size.
  const open = text.length > 0 || focused || !coarsePointer();

  // The box is as tall as its text, up to a limit.
  // biome-ignore lint/correctness/useExhaustiveDependencies: measured again whenever the text or its row changes.
  useLayoutEffect(() => {
    const el = field.current;
    if (!el) return;
    el.style.height = "auto";
    const line = Number.parseFloat(getComputedStyle(el).lineHeight) || 24;
    const max = Math.min(line * MAX_LINES, window.innerHeight * 0.4);
    const full = el.scrollHeight;
    el.style.height = `${Math.max(line, Math.min(full, max))}px`;
    el.toggleAttribute("data-scrolls", full > max + 1);
  }, [text, open]);

  // The text box changes rows when the tray opens: carry it there instead of letting it jump.
  const wasOpen = useRef(open);
  const before = useRef<DOMRect | null>(null);
  if (wasOpen.current !== open && field.current) {
    before.current = field.current.getBoundingClientRect();
  }
  useLayoutEffect(() => {
    if (wasOpen.current === open) return;
    wasOpen.current = open;
    const el = field.current;
    const from = before.current;
    before.current = null;
    if (!el || !from || prefersReducedMotion()) return;
    const to = el.getBoundingClientRect();
    for (const a of el.getAnimations()) if (a.id === "tray-carry") a.cancel();
    const a = el.animate(
      [
        { transform: `translate(${from.left - to.left}px, ${from.top - to.top}px)` },
        { transform: "translate(0, 0)" },
      ],
      { duration: motion.duration.panel, easing: GROW },
    );
    a.id = "tray-carry";
  }, [open]);

  const take = useCallback(
    (words: string, from: HTMLElement) => {
      const el = field.current;
      if (!el) return;
      draft.setText(words);
      if (!coarsePointer()) el.focus({ preventScroll: true });
      // After the box has its new text and place.
      requestAnimationFrame(() => {
        if (from.isConnected && el.isConnected) flights.drop(from, el);
      });
    },
    [draft.setText, flights],
  );
  useEffect(() => {
    onFill(take);
    return () => onFill(null);
  }, [onFill, take]);

  const canSend =
    text.trim().length > 0 && !sending && screen?.ready === true && screen.live === null;

  const send = async () => {
    const el = field.current;
    if (!canSend || !screen || !el) return;
    const value = text;
    const hadFocus = document.activeElement === el;
    if (guest) {
      // The text stays in the box, and is sent once they are in (ADR 0006, decision 11).
      guest.signIn("send");
      return;
    }
    setSending(true);
    try {
      const models = await permittedModels();
      if (!models) return; // said no: nothing was sent, and the text stays in the box
      flights.depart(value, el);
      draft.clear();
      props.onSent(hadFocus && !coarsePointer());
      await screen.send(value, models);
    } catch (err) {
      flights.stay();
      draft.setText(value); // nothing is lost
      log.error("composer.send_failed", { err });
    } finally {
      setSending(false);
    }
  };

  // What was typed before signing in arrives with the person, on Home, where it was typed;
  // sent at once if sending is what asked for the sign-in.
  const [arrived, setArrived] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, when the box is first drawn.
  useEffect(() => {
    if (guest || threadId !== null) return;
    const carried = carry.take();
    if (!carried) return;
    draft.setText(carried.text);
    setArrived(carried.send);
  }, []);
  const sendArrived = useRef(send);
  sendArrived.current = send;
  useEffect(() => {
    if (!arrived || !canSend) return;
    setArrived(false);
    void sendArrived.current();
  }, [arrived, canSend]);

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing || coarsePointer()) return;
    e.preventDefault();
    void send();
  };

  // One model, or every model the message goes to at once: the chip always says how many.
  const asked = options ? modelsToAsk(options).flatMap((id) => modelInfo(id) ?? []) : [];
  const noModels = options?.models?.length === 0;
  const replyTo = screen?.replyTo ? modelInfo(screen.replyTo)?.short : undefined;
  const name = !threadId ? "Ask anything" : replyTo ? `Reply to ${replyTo}` : "Reply";

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: the whole resting row is the text box for a pointer; keys reach the box itself.
    <form
      ref={props.ref}
      className="tray-panel tray-compose composer"
      data-on={props.on || undefined}
      data-open={open || undefined}
      data-threads={props.threadsInTray || undefined}
      inert={!props.on}
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
      onClick={(e) => {
        const target = e.target as Element;
        if (!target.closest("button, textarea")) field.current?.focus({ preventScroll: true });
      }}
    >
      <label htmlFor="composer" className="sr-only">
        {name}
      </label>
      <textarea
        id="composer"
        ref={field}
        className="tray-input"
        rows={1}
        value={text}
        placeholder={name}
        autoComplete="off"
        enterKeyHint="enter"
        onChange={(e) => draft.setText(e.target.value)}
        onKeyDown={onKeyDown}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
      />
      {props.threadsInTray && (
        <button
          type="button"
          className="tray-ic tray-threads"
          aria-haspopup="dialog"
          title="Threads"
          onClick={() => dispatch({ type: "sheet", open: true })}
        >
          <Icon name="threads" />
          <span className="sr-only">Threads</span>
        </button>
      )}
      <button
        type="button"
        className="tray-chip"
        aria-expanded={guest ? undefined : false}
        aria-controls={guest ? undefined : "tray-models"}
        disabled={!options || noModels}
        onClick={() => (guest ? guest.signIn("model") : dispatch({ type: "models" }))}
      >
        <span className="sr-only">
          {asked.length > 1 ? "Models: " : "Model: "}
          {noModels ? "No model available" : asked.map((m) => m.label).join(", ")}
        </span>
        <span aria-hidden="true">{noModels ? "No model" : chipLabel(asked)}</span>
        <Icon name="down" small />
      </button>
      <button type="submit" className="tray-send" title="Send (Enter)" disabled={!canSend}>
        <Icon name="send" />
        <span className="sr-only">Send</span>
      </button>
    </form>
  );
}
