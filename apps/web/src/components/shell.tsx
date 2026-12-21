import { Link, Outlet, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useApp } from "../app-context";
import { threadList } from "../data/queries";
import { useLiveQuery } from "../data/react";
import { SyncStatus } from "./sync-status";
import { ThreadList } from "./thread-list";
import { NARROW, useMedia } from "./use-media";

const MOD =
  typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl+";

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
            <Link to="/" className="btn-quiet" title={`New thread (${MOD}⇧O)`}>
              New thread
            </Link>
          </header>
          {threads && <ThreadList threads={threads} />}
          <SyncStatus />
        </aside>
      )}
      <div className="main" id="main">
        <div className="topbar">
          {!narrow && (
            <button
              type="button"
              className="btn-quiet"
              aria-pressed={!hidden}
              title={`${hidden ? "Show" : "Hide"} sidebar (${MOD}B)`}
              onClick={() => setHidden((h) => !h)}
            >
              {hidden ? "Show threads" : "Hide threads"}
            </button>
          )}
          {(narrow || hidden) && (
            <Link to="/" className="btn-quiet">
              Home
            </Link>
          )}
          {(narrow || hidden) && <SyncStatus />}
        </div>
        <Outlet />
      </div>
    </div>
  );
}
