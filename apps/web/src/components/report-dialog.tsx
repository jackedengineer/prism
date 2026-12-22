import { REPORT_REASONS, whatToDo } from "@prism/client";
import { MAX_REPORT_NOTE, type ReportReason, SUPPORT_EMAIL } from "@prism/protocol";
import { useState } from "react";
import { uuidv7 } from "uuidv7";
import { useApp } from "../app-context";
import { Dialog } from "./dialog";

/**
 * Reports an answer without leaving Prism (brief B11; Google Play and the App Store require
 * it). Choosing a reason moves on, and nothing is sent before what we'll receive is shown.
 */
export function ReportDialog(props: {
  runId: string;
  question: string;
  answer: string;
  onClose: () => void;
}) {
  const { account, workspaceId, log } = useApp();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState("");
  const [state, setState] = useState<"ask" | "sending" | "sent" | "gone" | "failed">("ask");
  const [advice, setAdvice] = useState("");
  // One id for every try, so a report whose reply was lost isn't recorded twice.
  const [id] = useState(uuidv7);
  const { runId, onClose } = props;

  if (state === "sent" || state === "gone") {
    return (
      <Dialog
        title={state === "sent" ? "Thank you. Your report is sent." : "That answer is gone"}
        onClose={onClose}
      >
        <p>
          {state === "sent"
            ? "Someone will read it. If it’s urgent, or you want a reply, write to us at "
            : "It was deleted before your report arrived, so there was nothing to send. You can write to us at "}
          <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.
        </p>
        <div className="ask-yes">
          <button type="button" className="btn btn-main" onClick={onClose}>
            Done
          </button>
        </div>
      </Dialog>
    );
  }

  if (!reason) {
    return (
      <Dialog title="What’s wrong with this answer?" onClose={onClose}>
        <ul className="choices">
          {REPORT_REASONS.map((r) => (
            <li key={r.id}>
              <button type="button" onClick={() => setReason(r.id)}>
                {r.label}
              </button>
            </li>
          ))}
        </ul>
        <button type="button" className="btn" onClick={onClose}>
          Cancel
        </button>
      </Dialog>
    );
  }

  const send = async () => {
    setState("sending");
    try {
      const trimmed = note.trim();
      setState(
        await account.report({
          id,
          workspaceId,
          runId,
          reason,
          ...(trimmed ? { note: trimmed } : {}),
        }),
      );
    } catch (err) {
      log.warn("report.failed", { runId, err });
      setAdvice(whatToDo(err));
      setState("failed");
    }
  };

  return (
    <Dialog title="Send this report?" onClose={onClose}>
      <p>
        Reason: {REPORT_REASONS.find((r) => r.id === reason)?.label}{" "}
        <button type="button" className="link-btn" onClick={() => setReason(null)}>
          Change
        </button>
      </p>
      <label className="field">
        <span>Anything to add? You can skip this.</span>
        <textarea
          rows={3}
          maxLength={MAX_REPORT_NOTE}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </label>
      <h3>What we’ll receive</h3>
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: it scrolls, so keyboards must reach it. */}
      <section className="evidence" aria-label="What we’ll receive" tabIndex={0}>
        <h4>Your question</h4>
        <p>{props.question}</p>
        <h4>The answer</h4>
        <p>{props.answer}</p>
      </section>
      <p>The rest of the thread isn’t sent.</p>
      {state === "failed" && (
        <p className="inline-error" role="alert">
          That didn’t send. {advice}
        </p>
      )}
      <div className="ask-yes">
        <button
          type="button"
          className="btn btn-main"
          disabled={state === "sending"}
          onClick={() => void send()}
        >
          {state === "sending" ? "Sending" : "Send report"}
        </button>
        <button type="button" className="btn" onClick={onClose}>
          Cancel
        </button>
      </div>
    </Dialog>
  );
}
