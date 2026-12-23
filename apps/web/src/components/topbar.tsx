import { createContext, type ReactNode, useContext } from "react";
import { AccountSpot } from "./account";
import { useGuest } from "./guest";
import { Icon } from "./icon";
import { warmGoogleSignIn } from "./sign-in";

const MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

/** What a screen's bar needs to know about the layout around it. */
export interface ShellState {
  /** The phone layout: no sidebar, threads are in the tray. */
  narrow: boolean;
  sidebarHidden: boolean;
  toggleSidebar: () => void;
}

export const ShellContext = createContext<ShellState | null>(null);

/**
 * The bar at the top of a screen. On a wide window it starts with the button that hides and
 * shows the sidebar; what follows is the screen's own (its name, its options). It ends, at the
 * top right, with the account: Sign in until someone has, then who they are.
 */
export function Topbar(props: { className?: string; children?: ReactNode }) {
  const shell = useContext(ShellContext);
  const guest = useGuest();
  return (
    <header className={props.className ? `topbar ${props.className}` : "topbar"}>
      {shell && !shell.narrow && (
        <button
          type="button"
          className="icon-btn sidebar-toggle"
          title={`${shell.sidebarHidden ? "Show" : "Hide"} threads (${MAC ? "⌘" : "Ctrl+"}B)`}
          aria-keyshortcuts={MAC ? "Meta+B" : "Control+B"}
          onClick={shell.toggleSidebar}
        >
          <Icon name="sidebar" />
          <span className="sr-only">{shell.sidebarHidden ? "Show threads" : "Hide threads"}</span>
        </button>
      )}
      {props.children}
      <div className="topbar-end">
        {guest ? (
          <button
            type="button"
            className="top-sign-in"
            onPointerEnter={warmGoogleSignIn}
            onFocus={warmGoogleSignIn}
            onClick={() => guest.signIn("button")}
          >
            Sign in
          </button>
        ) : (
          shell && <AccountSpot />
        )}
      </div>
    </header>
  );
}
