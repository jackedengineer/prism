import { threadList } from "@prism/client";
import { useLiveQuery } from "@prism/client/react";
import { Link, Outlet, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useApp } from "../app-context";
import { TrayProvider } from "../tray/context";
import { Tray } from "../tray/tray";
import { Icon } from "./icon";
import { RejectionNotices } from "./rejection-notices";
import { SyncStatus } from "./sync-status";
import { ThreadList } from "./thread-list";
import { ShellContext, type ShellState } from "./topbar";
import { NARROW, useMedia } from "./use-media";

const MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
const MOD = MAC ? "⌘" : "Ctrl+";
const SHIFT = MAC ? "⇧" : "Shift+";

/**
 * The page for reading and one tray for everything else (ADR 0005). On a wide window the
 * threads sit in a sidebar; on a phone, or with the sidebar hidden, they are in the tray.
 */
export function Shell() {
  const { deviceId } = useApp();
  const narrow = useMedia(NARROW);
  const [hidden, setHidden] = useState(false);
  const navigate = useNavigate();
  const threads = useLiveQuery((store) => threadList(store, deviceId), [deviceId]);
  // Held in state, not refs: the tray is drawn inside the stage, so it mounts before the
  // stage's own ref is set, and has to be told when the elements exist.
  const [stage, setStage] = useState<HTMLDivElement | null>(null);
  const [page, setPage] = useState<HTMLDivElement | null>(null);
  const toggleSidebar = useCallback(() => setHidden((h) => !h), []);
  const shell = useMemo<ShellState>(
    () => ({ narrow, sidebarHidden: hidden, toggleSidebar }),
    [narrow, hidden, toggleSidebar],
  );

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
    <TrayProvider>
      <div className="shell" data-sidebar={showSidebar ? "shown" : "hidden"}>
        <ShellContext.Provider value={shell}>
          <a href="#main" className="skip-link">
            Skip to conversation
          </a>
          {showSidebar && (
            <aside className="sidebar" aria-label="Threads and status">
              <header className="sidebar-head">
                <Link to="/" className="brand">
                  <Icon name="prism" small />
                  Prism
                </Link>
              </header>
              <div className="side-top">
                <Link
                  to="/"
                  activeOptions={{ exact: true }}
                  className="new-thread"
                  title={`New thread (${MOD}${SHIFT}O)`}
                  aria-keyshortcuts={MAC ? "Meta+Shift+O" : "Control+Shift+O"}
                >
                  <Icon name="plus" small />
                  <span>New thread</span>
                  {/* No aria-label: the name is the visible text, shortcut included (WCAG 2.5.3). */}
                  <kbd>{`${MOD}${SHIFT}O`}</kbd>
                </Link>
              </div>
              {threads && <ThreadList threads={threads} />}
              <div className="side-foot">
                <SyncStatus />
                <Link to="/settings" className="btn-quiet settings-link">
                  Settings
                </Link>
              </div>
            </aside>
          )}
          <div className="stage" ref={setStage}>
            <div className="page" ref={setPage} id="main">
              <RejectionNotices />
              <Outlet />
            </div>
            {/* The tray puts itself away on a screen with nothing to ask (Settings). */}
            <Tray stage={stage} page={page} threadsInTray={!showSidebar} threads={threads} />
          </div>
        </ShellContext.Provider>
      </div>
    </TrayProvider>
  );
}
