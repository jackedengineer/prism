import { useLiveQuery } from "@prism/client/react";
import { type KeyboardEvent, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useApp } from "../app-context";
import { Icon } from "./icon";

const DRAFT_SAVE_MS = 1_000;

export interface ComposerProps {
  /** null for a new thread. */
  threadId: string | null;
  /** Set while an answer is being written: Stop replaces Send. */
  answering: boolean;
  onSend: (text: string) => Promise<void>;
  onStop?: () => void;
  autoFocus?: boolean;
  placeholder?: string;
}

/**
 * The message box (brief A3). Grows to 40% of the window, then scrolls. Enter sends and
 * Shift+Enter adds a line. Drafts are saved a second after typing stops.
 */
export function Composer(props: ComposerProps) {
  const { actions, deviceId, log } = useApp();
  const ref = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const dirty = useRef(false);
  const draftKey = props.threadId ?? "new";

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

  // Load this device's draft, and take a newer one (such as a withdrawn message) while the box
  // is empty; never replace what is being typed (architecture §8).
  const loaded = useRef<string | null>(null);
  useEffect(() => {
    if (saved === undefined) return;
    const draft = saved[0]?.text ?? "";
    if (loaded.current !== draftKey) {
      loaded.current = draftKey;
      if (!dirty.current) setText(draft);
    } else if (!dirty.current && text === "" && draft !== "") {
      setText(draft);
    }
  }, [saved, draftKey, text]);

  useEffect(() => {
    if (!dirty.current) return;
    const t = setTimeout(() => {
      dirty.current = false;
      void actions.saveDraft(props.threadId, text);
    }, DRAFT_SAVE_MS);
    return () => clearTimeout(t);
  }, [text, props.threadId, actions]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: the height must be measured again whenever the text changes.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, window.innerHeight * 0.4)}px`;
  }, [text]);

  const canSend = text.trim().length > 0 && !sending && !props.answering;

  const send = async () => {
    if (!canSend) return;
    const value = text;
    setSending(true);
    dirty.current = false;
    setText("");
    try {
      await props.onSend(value);
    } catch (err) {
      setText(value); // nothing is lost
      log.error("composer.send_failed", { err });
    } finally {
      setSending(false);
      ref.current?.focus();
    }
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void send();
    }
  };

  return (
    <form
      className="composer"
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      <label htmlFor={`composer-${draftKey}`} className="sr-only">
        {props.threadId ? "Reply" : "Ask anything"}
      </label>
      <textarea
        id={`composer-${draftKey}`}
        ref={ref}
        rows={1}
        value={text}
        // biome-ignore lint/a11y/noAutofocus: the composer is the app's first action (brief A1).
        autoFocus={props.autoFocus}
        placeholder={props.placeholder ?? (props.threadId ? "Reply" : "Ask anything")}
        onChange={(e) => {
          dirty.current = true;
          setText(e.target.value);
        }}
        onKeyDown={onKeyDown}
        enterKeyHint="send"
      />
      <div className="composer-bar">
        <span className="composer-model">Simulated</span>
        {props.answering ? (
          <button type="button" className="send is-stop" title="Stop" onClick={props.onStop}>
            <Icon name="stop" />
            <span className="sr-only">Stop</span>
          </button>
        ) : (
          <button type="submit" className="send" title="Send (Enter)" disabled={!canSend}>
            <Icon name="send" />
            <span className="sr-only">Send</span>
          </button>
        )}
      </div>
    </form>
  );
}
