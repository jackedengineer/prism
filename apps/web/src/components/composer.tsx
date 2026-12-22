import { useAnswering, useDraft } from "@prism/client/react";
import { type KeyboardEvent, useLayoutEffect, useRef, useState } from "react";
import { useApp } from "../app-context";
import { Icon } from "./icon";
import { ModelPicker } from "./model-picker";

export interface ComposerProps {
  /** null for a new thread. */
  threadId: string | null;
  /** Set while an answer is being written: Stop replaces Send. */
  answering: boolean;
  /** Called with a model the person has allowed. */
  onSend: (text: string, modelId: string) => Promise<void>;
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
  const { permittedModel } = useAnswering();
  const ref = useRef<HTMLTextAreaElement>(null);
  const [sending, setSending] = useState(false);
  const draftKey = props.threadId ?? "new";
  const draft = useDraft(props.threadId, deviceId, (id, t) => actions.saveDraft(id, t));
  const { text } = draft;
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
    try {
      const modelId = await permittedModel();
      if (!modelId) return; // said no: nothing was sent, and the text stays in the box
      draft.clear();
      await props.onSend(value, modelId);
    } catch (err) {
      draft.setText(value); // nothing is lost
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
          draft.setText(e.target.value);
        }}
        onKeyDown={onKeyDown}
        enterKeyHint="send"
      />
      <div className="composer-bar">
        <ModelPicker />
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
