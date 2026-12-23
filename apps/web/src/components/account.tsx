import { useWorkspace } from "@prism/client/react";
import { PAGES } from "@prism/protocol";
import { Link } from "@tanstack/react-router";
import {
  createContext,
  type KeyboardEvent,
  type ReactNode,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { useApp } from "../app-context";
import { forget, initialOf, remember, remembered, type Who, whoLabel } from "../data/who";
import { Dialog } from "./dialog";
import { Icon } from "./icon";
import { SyncStatus } from "./sync-status";

interface WhoState {
  /** Who is signed in, as last heard from the server; null until it is known. */
  who: Who | null;
  /** The server couldn't be asked this time. */
  unreachable: boolean;
}

const WhoContext = createContext<WhoState | null>(null);

/**
 * Asks once which account this is, for the sidebar and Settings. What was heard last time is
 * shown at once, so the answer is there on opening the app and without a connection.
 */
export function WhoProvider(props: { children: ReactNode }) {
  const { account, userId } = useApp();
  const [who, setWho] = useState<Who | null>(() => remembered(localStorage, userId));
  const [unreachable, setUnreachable] = useState(false);
  useEffect(() => {
    let alive = true;
    account.info().then(
      ({ provider, email }) => {
        if (!alive) return;
        remember(localStorage, { userId, provider, email });
        setWho({ provider, email });
        setUnreachable(false);
      },
      () => alive && setUnreachable(true),
    );
    return () => {
      alive = false;
    };
  }, [account, userId]);
  const value = useMemo(() => ({ who, unreachable }), [who, unreachable]);
  return <WhoContext.Provider value={value}>{props.children}</WhoContext.Provider>;
}

export function useWho(): WhoState {
  const s = useContext(WhoContext);
  if (!s) throw new Error("useWho outside WhoProvider");
  return s;
}

/** "Signed in as …", as a sentence. */
export function signedInAs(who: Who): string {
  return `Signed in as ${who.email ?? "a development account"}`;
}

/**
 * Signing out, wherever it is asked for. Changes that haven't reached the server would be
 * lost, so those are asked about first; otherwise it just happens.
 */
export function useSignOut(): { ask: () => void; busy: boolean; dialog: ReactNode } {
  const { signOut } = useApp();
  const workspace = useWorkspace();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const leave = () => {
    setBusy(true);
    forget(localStorage);
    void signOut();
  };
  const ask = async () => {
    setBusy(true);
    // A failed check counts as something unsent: asking is safer than losing it.
    if (await workspace.allSent().catch(() => false)) return leave();
    setBusy(false);
    setAsking(true);
  };
  const dialog = asking && (
    <Dialog title="Sign out and lose what hasn’t been sent?" onClose={() => setAsking(false)}>
      <p>
        Some changes made here haven’t reached the server yet. Signing out removes them. Wait until
        the sync line says “Up to date” to keep them.
      </p>
      <div className="ask-yes">
        <button type="button" className="btn btn-main" onClick={() => setAsking(false)}>
          Stay signed in
        </button>
        <button type="button" className="btn" disabled={busy} onClick={leave}>
          Sign out anyway
        </button>
      </div>
    </Dialog>
  );
  return { ask: () => void ask(), busy, dialog };
}

/**
 * The account menu (Settings, help, sign out), and what its button needs. The menu is the
 * browser's own popover: a press beside it closes it. Escape is handled here, so it closes the
 * menu and nothing behind it, and focus goes back to the button.
 */
function useAccountMenu() {
  const { who } = useWho();
  const out = useSignOut();
  const id = useId();
  const menu = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const close = () => menu.current?.hidePopover();
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    // In a thread, Escape on its own selects the last message: not while a menu is open.
    if (e.key !== "Escape" || !menu.current?.matches(":popover-open")) return;
    e.stopPropagation();
    e.preventDefault();
    close();
    button.current?.focus();
  };
  const items = (at: "foot" | "top") => (
    <>
      <div id={id} ref={menu} popover="auto" className="account-menu" data-at={at}>
        <p className="account-menu-who">{who ? signedInAs(who) : "You’re signed in"}</p>
        <Link to="/settings" onClick={close}>
          Settings
        </Link>
        <a href={PAGES.support}>Help</a>
        <button
          type="button"
          disabled={out.busy}
          onClick={() => {
            close();
            out.ask();
          }}
        >
          {out.busy ? "Signing out" : "Sign out"}
        </button>
      </div>
      {out.dialog}
    </>
  );
  return { who, id, button, onKeyDown, items };
}

/**
 * The foot of the sidebar: who is signed in, with the sync line under it, always in view. The
 * row opens the account menu.
 */
export function AccountRow() {
  const { who, id, button, onKeyDown, items } = useAccountMenu();
  const initial = initialOf(who);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: hears Escape for the menu inside it; the button and the menu's items take the keys.
    <div className="account" onKeyDown={onKeyDown}>
      <span className="avatar" aria-hidden="true">
        {initial ?? <Icon name="person" small />}
      </span>
      <div className="account-lines">
        <button ref={button} type="button" className="account-button" popoverTarget={id}>
          <span className="account-name">{whoLabel(who)}</span>
          <span className="sr-only">, account menu</span>
        </button>
        <SyncStatus />
      </div>
      <Icon name="updown" small />
      {items("foot")}
    </div>
  );
}

/**
 * The top right of every screen: the account, where Sign in was before there was one. The
 * same menu as the sidebar's row, which isn't there on a narrow window or when it is hidden.
 */
export function AccountSpot() {
  const { who, id, button, onKeyDown, items } = useAccountMenu();
  const initial = initialOf(who);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: hears Escape for the menu inside it; the button and the menu's items take the keys.
    <div className="account-spot" onKeyDown={onKeyDown}>
      <button ref={button} type="button" className="account-spot-button" popoverTarget={id}>
        <span className="avatar" aria-hidden="true">
          {initial ?? <Icon name="person" small />}
        </span>
        <span className="sr-only">Account</span>
      </button>
      {items("top")}
    </div>
  );
}
