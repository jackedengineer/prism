import { threadList } from "@prism/client";
import { useLiveQuery } from "@prism/client/react";
import { Link, Outlet, useNavigate } from "@tanstack/react-router";
import {
  type ReactNode,
  type TransitionEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useApp } from "../app-context";
import { TrayProvider } from "../tray/context";
import { prefersReducedMotion } from "../tray/input";
import { Tray } from "../tray/tray";
import { AccountRow, WhoProvider } from "./account";
import { AllowanceProvider } from "./allowance";
import { useGuest } from "./guest";
import { Icon } from "./icon";
import { RejectionNotices } from "./rejection-notices";
import { ThreadList } from "./thread-list";
import { ShellContext, type ShellState } from "./topbar";
import { NARROW, useMedia } from "./use-media";

const MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
const MOD = MAC ? "⌘" : "Ctrl+";
const SHIFT = MAC ? "⇧" : "Shift+";
/** Longer than the sidebar's slide (app.css), for a slide that never reports its end. */
const SLIDE_LIMIT_MS = 600;

/** Who is signed in is asked for once, for everything in the shell; a guest is nobody. */
function Who(props: { guest: boolean; children: ReactNode }) {
  return props.guest ? (
    props.children
  ) : (
    <WhoProvider>
      <AllowanceProvider>{props.children}</AllowanceProvider>
    </WhoProvider>
  );
}

/**
 * The foot of the sidebar while nobody is signed in: what an account is for, and the way in.
 */
function GuestFoot() {
  const guest = useGuest();
  if (!guest) return null;
  return (
    <div className="guest-foot">
      <p>Sign in to keep your threads, on your phone and the web.</p>
      <button type="button" className="btn" onClick={() => guest.signIn("button")}>
        Sign in
      </button>
    </div>
  );
}

/**
 * The page for reading and one tray for everything else (ADR 0005). On a wide window the
 * threads sit in a sidebar; on a phone, or with the sidebar hidden, they are in the tray.
 */
export function Shell() {
  const { deviceId } = useApp();
  const guest = useGuest();
  const narrow = useMedia(NARROW);
  const [hidden, setHidden] = useState(false);
  // Hidden by its button, the sidebar slides out of sight and is only then taken away. Until
  // then it is still drawn but can't be used.
  const [leaving, setLeaving] = useState(false);
  // What a key does is there at once (ADR 0005, decision 10); so is everything with reduced
  // motion, where the slide would never run and so never end.
  const [snap, setSnap] = useState(false);
  const isHidden = useRef(hidden);
  const toggle = useCallback((byKey: boolean) => {
    const hide = !isHidden.current;
    const moves = !byKey && !prefersReducedMotion();
    isHidden.current = hide;
    setSnap(!moves);
    setHidden(hide);
    setLeaving(hide && moves);
  }, []);
  // A slide that is cut short (the window made narrow, the tab hidden) may never report its end.
  useEffect(() => {
    if (!leaving) return;
    const t = setTimeout(() => setLeaving(false), SLIDE_LIMIT_MS);
    return () => clearTimeout(t);
  }, [leaving]);
  const slid = (e: TransitionEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget && e.propertyName === "grid-template-columns") {
      setLeaving(false);
    }
  };
  const navigate = useNavigate();
  const threads = useLiveQuery((store) => threadList(store, deviceId), [deviceId]);
  // Held in state, not refs: the tray is drawn inside the stage, so it mounts before the
  // stage's own ref is set, and has to be told when the elements exist.
  const [stage, setStage] = useState<HTMLDivElement | null>(null);
  const [page, setPage] = useState<HTMLDivElement | null>(null);
  const toggleSidebar = useCallback(() => toggle(false), [toggle]);
  const shell = useMemo<ShellState>(
    () => ({ narrow, sidebarHidden: hidden, toggleSidebar }),
    [narrow, hidden, toggleSidebar],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && !e.shiftKey && e.key.toLowerCase() === "b") {
        e.preventDefault();
        toggle(true);
      } else if (mod && e.shiftKey && e.key.toLowerCase() === "o") {
        e.preventDefault();
        void navigate({ to: "/" });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navigate, toggle]);

  const showSidebar = !narrow && !hidden;
  const drawSidebar = !narrow && (!hidden || leaving);

  return (
    <TrayProvider>
      <div
        className="shell"
        data-who={guest ? "guest" : "member"}
        data-sidebar={showSidebar ? "shown" : "hidden"}
        data-snap={snap ? "" : undefined}
        onTransitionEnd={slid}
      >
        <ShellContext.Provider value={shell}>
          <Who guest={guest !== null}>
            <a href="#main" className="skip-link">
              Skip to conversation
            </a>
            {drawSidebar && (
              <aside className="sidebar" aria-label="Threads and status" inert={!showSidebar}>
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
                {guest ? (
                  <div className="thread-list" />
                ) : (
                  threads && <ThreadList threads={threads} />
                )}
                <div className="side-foot">{guest ? <GuestFoot /> : <AccountRow />}</div>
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
          </Who>
        </ShellContext.Provider>
      </div>
    </TrayProvider>
  );
}
