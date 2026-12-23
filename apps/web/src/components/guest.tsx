import { carry } from "@prism/client";
import { PAGES } from "@prism/protocol";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from "react";
import type { Account, SessionManager } from "../data/session";
import { Dialog } from "./dialog";
import { type GoogleMissing, SignInWays } from "./sign-in";

/** What someone was doing when they were asked to sign in. */
export type SignInReason = "button" | "send" | "model" | "thread";

export interface Guest {
  /** Opens the sign-in dialog, saying why it is being asked for. */
  signIn: (why: SignInReason) => void;
  /** Someone signed out on this page a moment ago. */
  signedOut: boolean;
}

const GuestContext = createContext<Guest | null>(null);

/** Null when someone is signed in. */
export function useGuest(): Guest | null {
  return useContext(GuestContext);
}

const TITLE: Record<SignInReason, string> = {
  button: "Sign in to Prism",
  send: "Sign in to send your message",
  model: "Sign in to choose a model",
  thread: "Sign in to open this thread",
};
const WHY: Record<SignInReason, string> = {
  button: "Your threads are kept on your account, on your phone and the web.",
  send: "It stays in the box, and is sent as soon as you’re in.",
  model: "The model you choose is kept on your account.",
  thread: "Threads are kept on the account they were written in.",
};

/**
 * The interface while nobody is signed in (ADR 0006, decisions 10 to 12). Everything is where
 * it will be afterwards; what needs an account asks for one in a dialog, and what was typed
 * goes with the person into the app they sign in to.
 */
export function GuestProvider(props: {
  sessions: SessionManager;
  signedOut: boolean;
  onSignedIn: (a: Account) => void;
  onGoogleMissing?: (why: GoogleMissing) => void;
  /**
   * A sign-in on Google's own page came back and didn't finish. The dialog opens with it, so
   * it is said where they can try again.
   */
  problem?: string | null;
  children: ReactNode;
}) {
  const { sessions, signedOut, onSignedIn } = props;
  const [why, setWhy] = useState<SignInReason | null>(props.problem ? "button" : null);
  /** Said once: the dialog opened again later starts clean. */
  const [problem, setProblem] = useState(props.problem ?? null);
  // Signed in, and the account's data is being opened behind the dialog.
  const [entering, setEntering] = useState(false);
  /** What had focus when the dialog opened, to give it back. */
  const opener = useRef<HTMLElement | null>(null);

  const signIn = useCallback((reason: SignInReason) => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setWhy(reason);
  }, []);
  const guest = useMemo(() => ({ signIn, signedOut }), [signIn, signedOut]);

  const close = () => {
    if (entering) return;
    setWhy(null);
    setProblem(null);
    const back = opener.current;
    opener.current = null;
    // After the dialog is gone, or the browser puts focus on the page instead.
    requestAnimationFrame(() => back?.isConnected && back.focus({ preventScroll: true }));
  };

  return (
    <GuestContext.Provider value={guest}>
      {props.children}
      {why && (
        <Dialog className="ask-sign-in" title={TITLE[why]} onClose={close} closeLabel="Not now">
          <p>{WHY[why]}</p>
          <SignInWays
            sessions={sessions}
            onGoogleMissing={props.onGoogleMissing}
            problem={problem}
            // Leaving for Google's page: whether sending is what asked goes with the words.
            onLeaving={() => carry.thenSend(why === "send")}
            onSignedIn={(a) => {
              carry.thenSend(why === "send");
              setEntering(true);
              onSignedIn(a);
            }}
          />
          {entering && (
            <p className="sign-in-opening" role="status">
              Opening your threads
            </p>
          )}
          <p className="terms">
            By continuing you confirm you are 18 or over and accept the{" "}
            <a href={PAGES.terms}>Terms</a>. Read how we handle your data in the{" "}
            <a href={PAGES.privacy}>Privacy policy</a>.
          </p>
        </Dialog>
      )}
    </GuestContext.Provider>
  );
}
