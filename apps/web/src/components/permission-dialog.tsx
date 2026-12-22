import type { PermissionRequest } from "@prism/client/react";
import { modelInfo } from "@prism/models";
import { useLayoutEffect, useRef } from "react";

/**
 * Asks once for each AI company, at the moment something would be sent to it (brief A7). The
 * buttons come after what is sent, so nobody can agree before passing it. Closing it in any
 * way means no.
 */
export function PermissionDialog(props: { request: PermissionRequest }) {
  const { company, modelId, answer } = props.request;
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    ref.current?.showModal();
    // Not a button: the Enter that sent the message must never also say yes.
    heading.current?.focus();
  }, []);
  const model = modelInfo(modelId)?.label ?? "This model";

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: a click beside the dialog closes it; Esc does the same by keyboard.
    <dialog
      ref={ref}
      className="ask"
      aria-labelledby="ask-title"
      onCancel={(e) => {
        e.preventDefault();
        answer(false);
      }}
      onKeyDown={(e) => {
        // Esc closes this and nothing behind it.
        if (e.key === "Escape") e.stopPropagation();
      }}
      onClick={(e) => {
        if (e.target === ref.current) answer(false);
      }}
    >
      <div className="ask-body">
        <h2 id="ask-title" ref={heading} tabIndex={-1}>
          Send your messages to {company.name}?
        </h2>
        <p>
          {model} comes from {company.name}. You haven’t allowed this company to receive your
          messages yet.
        </p>
        <dl className="facts">
          {company.facts.map((f) => (
            <div key={f.label}>
              <dt>{f.label}</dt>
              <dd>{f.text}</dd>
            </div>
          ))}
        </dl>
        <p className="ask-links">
          <a href={company.termsUrl} target="_blank" rel="noreferrer">
            {company.name}’s terms
          </a>
          <a href={company.privacyUrl} target="_blank" rel="noreferrer">
            {company.name}’s privacy pages
          </a>
        </p>
        <div className="ask-yes">
          <button type="button" className="btn btn-main" onClick={() => answer(true)}>
            Allow {company.name}
          </button>
          <button type="button" className="btn" onClick={() => answer(false)}>
            Not now
          </button>
        </div>
        <p className="ask-note">You can take this back any time, in the model list.</p>
      </div>
    </dialog>
  );
}
