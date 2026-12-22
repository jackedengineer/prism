import { createContext, type ReactNode, useContext } from "react";
import { Icon } from "./icon";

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
 * shows the sidebar; what follows is the screen's own (its name, its options).
 */
export function Topbar(props: { className?: string; children?: ReactNode }) {
  const shell = useContext(ShellContext);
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
    </header>
  );
}
