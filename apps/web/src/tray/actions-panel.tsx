import { type Ref, useEffect, useState } from "react";
import { Icon, type IconName } from "../components/icon";
import { type AnswerHandle, useTray } from "./context";

/**
 * What can be done with the answer that was tapped: copy it, ask another model (its answer
 * goes beside this one), report it.
 * Reporting opens the same dialog as before (its steps are what the stores' rules were
 * checked against); the tray only leads to it.
 */
export function ActionsPanel(props: {
  ref: Ref<HTMLDivElement>;
  on: boolean;
  answer: AnswerHandle | null;
  onReport: () => void;
}) {
  const { dispatch } = useTray();
  const { answer } = props;
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(t);
  }, [copied]);
  // A different answer, or the panel put away: Copy says Copy again.
  // biome-ignore lint/correctness/useExhaustiveDependencies: resets when the panel shows or hides.
  useEffect(() => setCopied(false), [props.on]);

  return (
    // biome-ignore lint/a11y/useSemanticElements: a group of buttons, not a form's fieldset.
    <div
      ref={props.ref}
      id="tray-actions"
      role="group"
      aria-label="Answer actions"
      className="tray-panel tray-actions"
      data-on={props.on || undefined}
      inert={!props.on}
    >
      <button
        type="button"
        className="tray-act"
        data-done={copied || undefined}
        disabled={!answer?.text}
        onClick={() => {
          if (!answer) return;
          void navigator.clipboard.writeText(answer.text).then(() => setCopied(true));
        }}
      >
        <span className="tray-act-icon tray-two">
          <Icon name="copy" />
          <Icon name="check" />
        </span>
        {/* The name stays "Copy"; "Copied" is said once. */}
        <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
      </button>
      {answer?.retry && (
        <Action
          icon="retry"
          label="Ask another model"
          wide
          onClick={() => dispatch({ type: "retry" })}
        />
      )}
      {answer?.canReport && <Action icon="flag" label="Report" onClick={props.onReport} />}
      <Action icon="close" label="Close" onClick={() => dispatch({ type: "close" })} />
    </div>
  );
}

function Action(props: { icon: IconName; label: string; wide?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      className="tray-act"
      data-wide={props.wide || undefined}
      onClick={props.onClick}
    >
      <span className="tray-act-icon">
        <Icon name={props.icon} />
      </span>
      <span>{props.label}</span>
    </button>
  );
}
