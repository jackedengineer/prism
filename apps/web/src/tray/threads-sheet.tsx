import type { ThreadSummary } from "@prism/client";
import { Link } from "@tanstack/react-router";
import type { Ref } from "react";
import { Icon } from "../components/icon";
import { SyncStatus } from "../components/sync-status";
import { ThreadList } from "../components/thread-list";
import { useTray } from "./context";

/**
 * The tray opened all the way: every thread, a new one, and what the page has no room for on
 * a phone (sync state, Settings). It is dragged, flicked or tapped open and closed; the tray
 * moves it, this only says what is in it.
 */
export function ThreadsSheet(props: {
  ref: Ref<HTMLDivElement>;
  listRef: Ref<HTMLElement>;
  /** Threads are in the tray (the phone layout, or the sidebar hidden). Otherwise it is empty. */
  inTray: boolean;
  open: boolean;
  threads: ThreadSummary[] | undefined;
}) {
  const { dispatch } = useTray();
  const close = () => dispatch({ type: "sheet", open: false });
  return (
    <div
      ref={props.ref}
      className="tray-sheet"
      role="dialog"
      aria-modal="true"
      aria-label="Threads"
      inert={!props.open}
    >
      {props.inTray && <Contents {...props} close={close} />}
    </div>
  );
}

function Contents(props: {
  listRef: Ref<HTMLElement>;
  threads: ThreadSummary[] | undefined;
  close: () => void;
}) {
  const { close } = props;
  return (
    <>
      <div className="sheet-head">
        <span className="sheet-grab" aria-hidden="true" />
        <h2 className="sheet-title">Threads</h2>
        <Link to="/" className="sheet-new" onClick={close}>
          <Icon name="plus" small />
          New thread
        </Link>
      </div>
      {props.threads && props.threads.length > 0 ? (
        <ThreadList
          threads={props.threads}
          variant="sheet"
          scrollRef={props.listRef}
          onPick={close}
        />
      ) : (
        <p className="sheet-empty">Your threads will be listed here.</p>
      )}
      <div className="sheet-foot">
        <SyncStatus />
        <Link to="/settings" className="tray-quiet" onClick={close}>
          Settings
        </Link>
      </div>
    </>
  );
}
