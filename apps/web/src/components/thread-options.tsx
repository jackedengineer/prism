import type { ThreadView } from "@prism/client";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useApp } from "../app-context";
import { Dialog } from "./dialog";
import { Icon } from "./icon";

const MAX_TITLE = 200;

/** Rename, pin or delete this thread. */
export function ThreadOptions(props: { view: ThreadView; title: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="icon-btn"
        aria-haspopup="dialog"
        title="Thread options"
        onClick={() => setOpen(true)}
      >
        <Icon name="more" />
        <span className="sr-only">Thread options</span>
      </button>
      {open && <Options {...props} onClose={() => setOpen(false)} />}
    </>
  );
}

function Options(props: { view: ThreadView; title: string; onClose: () => void }) {
  const { actions } = useApp();
  const navigate = useNavigate();
  const { thread } = props.view;
  const { onClose } = props;
  const [title, setTitle] = useState(props.title);
  const [deleting, setDeleting] = useState(false);

  if (deleting) {
    return (
      <Dialog title="Delete this thread?" onClose={onClose}>
        <p>Its questions and answers are deleted on every device. It can’t be undone.</p>
        <div className="ask-yes">
          <button
            type="button"
            className="btn btn-ink"
            onClick={async () => {
              await actions.delete(thread.id);
              await navigate({ to: "/" });
            }}
          >
            Delete thread
          </button>
          <button type="button" className="btn" onClick={onClose}>
            Keep it
          </button>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog title="Thread options" onClose={onClose}>
      <form
        className="field"
        onSubmit={(e) => {
          e.preventDefault();
          const next = title.trim();
          if (next && next !== props.title) void actions.rename(thread.id, next);
          onClose();
        }}
      >
        <label htmlFor="thread-title">Name</label>
        <input
          id="thread-title"
          value={title}
          maxLength={MAX_TITLE}
          onChange={(e) => setTitle(e.target.value)}
        />
        <button type="submit" className="btn btn-main" disabled={!title.trim()}>
          Save name
        </button>
      </form>
      <div className="ask-yes">
        <button
          type="button"
          className="btn"
          onClick={() => {
            void actions.pin(thread.id, !thread.pinned);
            onClose();
          }}
        >
          {thread.pinned ? "Unpin" : "Pin to the top"}
        </button>
        <button type="button" className="btn" onClick={() => setDeleting(true)}>
          Delete thread
        </button>
      </div>
    </Dialog>
  );
}
