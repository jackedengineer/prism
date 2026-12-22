import { describeRejection } from "@prism/client";
import { useRejections } from "@prism/client/react";
import { CopyButton } from "./copy-button";
import { Icon } from "./icon";

/**
 * Changes the server refused, each with the reason and, when the person typed it, the text to
 * copy: the change is gone from this device, so this is the last place it exists (brief §8).
 * Stays until dismissed.
 */
export function RejectionNotices() {
  const { list, dismiss } = useRejections();
  if (list.length === 0) return null;
  return (
    <section className="rejections" aria-label="Changes that weren't saved">
      {list.map((r) => {
        const n = describeRejection(r);
        return (
          <div key={r.op.opId} className="rejection" role="alert">
            <Icon name="alert" small />
            <div className="rejection-body">
              <p className="rejection-title">{n.title}</p>
              <p className="rejection-reason">{n.reason}</p>
              {n.copyText && <blockquote className="rejection-text">{n.copyText}</blockquote>}
              <div className="rejection-actions">
                {n.copyText && <CopyButton text={n.copyText} label="Copy your text" />}
                <button type="button" className="btn" onClick={() => dismiss(r.op.opId)}>
                  Dismiss
                </button>
              </div>
            </div>
          </div>
        );
      })}
    </section>
  );
}
