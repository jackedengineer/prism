import { type ReactNode, useId, useLayoutEffect, useRef } from "react";

/**
 * A modal question. Esc and a click beside it both mean no. Focus starts on the heading, not
 * on a button, so the key that opened it can never also answer it.
 */
export function Dialog(props: { title: string; onClose: () => void; children: ReactNode }) {
  const { title, onClose } = props;
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const id = useId();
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
      className="ask"
      aria-labelledby={id}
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
    </dialog>
  );
}
