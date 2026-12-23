import { type ReactNode, useId, useLayoutEffect, useRef, useState } from "react";
import { lastInput } from "../tray/input";
import { Icon } from "./icon";

/**
 * A modal question. Esc and a click beside it both mean no. Focus starts on the heading, not
 * on a button, so the key that opened it can never also answer it.
 */
export function Dialog(props: {
  title: string;
  onClose: () => void;
  /** Added to the dialog's own, for one that is laid out differently. */
  className?: string;
  /** Names a close button, for a dialog with no button of its own that means no. */
  closeLabel?: string;
  children: ReactNode;
}) {
  const { title, onClose } = props;
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const id = useId();
  // What a key opened is there at once; what a press opened rises into place (app.css).
  const [snap] = useState(() => lastInput() === "keyboard");
  useLayoutEffect(() => {
    ref.current?.showModal();
    heading.current?.focus();
  }, []);
  // A new question in the same dialog is read out from its heading too.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the title changes.
  useLayoutEffect(() => heading.current?.focus(), [title]);

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: a click beside the dialog closes it; Esc does the same by keyboard.
    <dialog
      ref={ref}
      className={props.className ? `ask ${props.className}` : "ask"}
      aria-labelledby={id}
      data-snap={snap ? "" : undefined}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onKeyDown={(e) => {
        // Esc closes this and nothing behind it.
        if (e.key === "Escape") e.stopPropagation();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <div className="ask-body">
        <h2 id={id} ref={heading} tabIndex={-1}>
          {title}
        </h2>
        {props.children}
      </div>
      {props.closeLabel && (
        <button type="button" className="icon-btn ask-close" onClick={onClose}>
          <Icon name="close" small />
          <span className="sr-only">{props.closeLabel}</span>
        </button>
      )}
    </dialog>
  );
}
