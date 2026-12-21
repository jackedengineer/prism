import { useEffect, useState } from "react";
import { Icon } from "./icon";

/** Copies text and confirms in place, not with a banner over the text (brief §9). */
export function CopyButton(props: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(t);
  }, [copied]);
  return (
    <button
      type="button"
      className="copy-btn"
      data-copied={copied || undefined}
      title={props.label ?? "Copy"}
      onClick={() => {
        void navigator.clipboard.writeText(props.text).then(() => setCopied(true));
      }}
    >
      <Icon name={copied ? "check" : "copy"} />
      {/* The name stays in the button; "Copied" shows beside the tick. */}
      <span aria-live="polite" className={copied ? undefined : "sr-only"}>
        {copied ? "Copied" : (props.label ?? "Copy")}
      </span>
    </button>
  );
}
