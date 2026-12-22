import { threadList } from "@prism/client";
import { useLiveQuery } from "@prism/client/react";
import { Link, Outlet, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useApp } from "../app-context";
import { Icon } from "./icon";
import { RejectionNotices } from "./rejection-notices";
import { SyncStatus } from "./sync-status";
import { ThreadList } from "./thread-list";
import { NARROW, useMedia } from "./use-media";

const MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
const MOD = MAC ? "⌘" : "Ctrl+";
const SHIFT = MAC ? "⇧" : "Shift+";

/** Sidebar, thread and nothing else. Complete with the sidebar hidden (brief §6). */
export function Shell() {
  const { deviceId } = useApp();
  const narrow = useMedia(NARROW);
  const [hidden, setHidden] = useState(false);
  const navigate = useNavigate();
  const threads = useLiveQuery((store) => threadList(store, deviceId), [deviceId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && !e.shiftKey && e.key.toLowerCase() === "b") {
        e.preventDefault();
        setHidden((h) => !h);
      } else if (mod && e.shiftKey && e.key.toLowerCase() === "o") {
        e.preventDefault();
        void navigate({ to: "/" });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navigate]);

  const showSidebar = !narrow && !hidden;

  return (
    <div className="shell" data-sidebar={showSidebar ? "shown" : "hidden"}>
      <a href="#main" className="skip-link">
        Skip to conversation
      </a>
      {showSidebar && (
        <aside className="sidebar" aria-label="Threads and status">
          <header className="sidebar-head">
            <Link to="/" className="brand">
              Prism
            </Link>
          </header>
          <div className="side-top">
            <Link
              to="/"
              activeOptions={{ exact: true }}
              className="btn-quiet new-thread"
              title={`New thread (${MOD}${SHIFT}O)`}
              aria-keyshortcuts={MAC ? "Meta+Shift+O" : "Control+Shift+O"}
            >
              <Icon name="compose" />
              <span>New thread</span>
              {/* No aria-label: the name is the visible text, shortcut included (WCAG 2.5.3). */}
              <kbd>{`${MOD}${SHIFT}O`}</kbd>
            </Link>
          </div>
          {threads && <ThreadList threads={threads} />}
          <div className="side-foot">
            <SyncStatus />
            <SignOutButton />
          </div>
        </aside>
      )}
      <div className="main" id="main">
        <div className="topbar">
          {!narrow && (
            <button
              type="button"
              className="icon-btn"
              aria-pressed={!hidden}
              title={`${hidden ? "Show" : "Hide"} sidebar (${MOD}B)`}
              onClick={() => setHidden((h) => !h)}
            >
              <Icon name="sidebar" />
              <span className="sr-only">{hidden ? "Show threads" : "Hide threads"}</span>
            </button>
          )}
          {(narrow || hidden) && (
            <Link to="/" className="btn-quiet home-link">
              <Icon name="back" />
              <span>Home</span>
            </Link>
          )}
          {(narrow || hidden) && <SyncStatus />}
        </div>
        <RejectionNotices />
        <Outlet />
      </div>
    </div>
  );
}

function SignOutButton() {
  const { signOut } = useApp();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className="btn-quiet sign-out"
      disabled={busy}
      onClick={() => {
        setBusy(true);
        void signOut();
      }}
    >
      Sign out
    </button>
  );
}
