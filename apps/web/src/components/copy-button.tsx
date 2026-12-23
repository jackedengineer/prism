import { useEffect, useState } from "react";
import { Icon } from "./icon";

/** Copies text and confirms in place, not with a banner over the text (brief §9). */
export function CopyButton(props: { text: string; label?: string }) {
  // "failed" when the browser refuses the clipboard: said in the same place, for the same time.
  const [said, setSaid] = useState<"copied" | "failed" | null>(null);
  const copied = said === "copied";
  useEffect(() => {
    if (!said) return;
    const t = setTimeout(() => setSaid(null), 1500);
    return () => clearTimeout(t);
  }, [said]);
  return (
    <button
      type="button"
      className="copy-btn"
      data-copied={copied || undefined}
      data-failed={said === "failed" || undefined}
      title={props.label ?? "Copy"}
      onClick={() => {
        navigator.clipboard.writeText(props.text).then(
          () => setSaid("copied"),
          () => setSaid("failed"),
        );
      }}
    >
      <Icon name={copied ? "check" : "copy"} />
      {/* The name stays in the button; "Copied" shows beside the tick. */}
      <span aria-live="polite" className={said ? undefined : "sr-only"}>
        {copied ? "Copied" : said ? "Couldn’t copy" : (props.label ?? "Copy")}
      </span>
    </button>
  );
}
