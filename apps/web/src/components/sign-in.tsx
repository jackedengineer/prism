import { whatToDo } from "@prism/client";
import { PAGES } from "@prism/protocol";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Account, SessionManager } from "../data/session";
import { isDark } from "../data/theme";
import { Icon } from "./icon";

const DEV_SIGN_IN = import.meta.env.VITE_DEV_SIGN_IN === "1";
// The browser tests set their own, in development builds only.
const GOOGLE_CLIENT_ID =
  import.meta.env.VITE_GOOGLE_CLIENT_ID ||
  (DEV_SIGN_IN ? (window as { prismTestGoogleClient?: string }).prismTestGoogleClient : undefined);
const GSI_SCRIPT = "https://accounts.google.com/gsi/client";

/**
 * Brief A7 step 2, for the web: one way in for now (Google). The age and terms line sits under
 * the buttons, not behind them. The Google button is Google's own, drawn by its script.
 */
export function SignIn(props: SignInProps) {
  return (
    <div className="sign-in-page">
      <main className="sign-in" aria-labelledby="sign-in-title">
        <p className="brand">
          <span className="mark" aria-hidden="true">
            <Icon name="prism" small />
          </span>
          Prism
        </p>
        <div className="sign-in-card">
          <h1 className="sign-in-lede">
            Ask Claude. Keep every answer, on your phone and the web.
          </h1>
          <h2 id="sign-in-title">Sign in or create an account</h2>
          {props.signedOut && (
            <p className="sign-in-note" role="status">
              You’re signed out. Your threads are no longer kept on this browser.
            </p>
          )}
          <SignInWays {...props} />
          <p className="terms">
            By continuing you confirm you are 18 or over and accept the{" "}
            <a href={PAGES.terms}>Terms</a>. Read how we handle your data in the{" "}
            <a href={PAGES.privacy}>Privacy policy</a>.
          </p>
        </div>
      </main>
      <footer className="sign-in-foot">
        <a href={PAGES.support}>Help</a>
      </footer>
    </div>
  );
}

/**
 * Why Google's button isn't there: its script didn't load, our own call for a nonce failed, or
 * Google drew nothing in time (it doesn't accept this address, or something stopped its frame).
 */
export type GoogleMissing = "no_script" | "no_nonce" | "no_button";

interface SignInProps {
  sessions: SessionManager;
  onSignedIn: (a: Account) => void;
  /** Someone signed out here a moment ago: say that it worked. */
  signedOut?: boolean | undefined;
  /** Called once if Google's button doesn't show, so a page nobody can sign in on is heard of. */
  onGoogleMissing?: ((why: GoogleMissing) => void) | undefined;
}

/** The buttons themselves, with what went wrong. Also on the page that deletes an account. */
export function SignInWays(props: SignInProps) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  const { sessions, onSignedIn } = props;

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  const finish = async (signIn: () => Promise<Account>) => {
    setBusy(true);
    setError(null);
    try {
      onSignedIn(await signIn());
    } catch (err) {
      setError(`That didn’t work. ${whatToDo(err)}`);
      setBusy(false);
    }
  };

  return (
    <>
      {!online && (
        <p className="inline-error" role="status">
          You’re offline. Signing in needs a connection.
        </p>
      )}
      {error && (
        <p className="inline-error" role="alert">
          {error}
        </p>
      )}
      <div className="ways" aria-busy={busy}>
        {GOOGLE_CLIENT_ID && online && (
          <GoogleButton
            clientId={GOOGLE_CLIENT_ID}
            sessions={sessions}
            onCredential={(c) => void finish(() => sessions.signInWithGoogle(c))}
            onMissing={props.onGoogleMissing}
          />
        )}
        {DEV_SIGN_IN && (
          <button
            type="button"
            className="btn"
            disabled={busy || !online}
            onClick={() => void finish(() => sessions.signInForDevelopment())}
          >
            Continue (development)
          </button>
        )}
        {!GOOGLE_CLIENT_ID && !DEV_SIGN_IN && (
          <p className="inline-error">Sign-in isn't set up for this copy of Prism.</p>
        )}
      </div>
    </>
  );
}

interface GoogleId {
  initialize(opts: {
    client_id: string;
    callback: (r: { credential: string }) => void;
    nonce: string;
    use_fedcm_for_button: boolean;
    ux_mode: "popup";
    context: "signin";
  }): void;
  renderButton(el: HTMLElement, opts: Record<string, string | number>): void;
}

declare global {
  interface Window {
    google?: { accounts: { id: GoogleId } };
  }
}

const GOOGLE_LIMIT_MS = 10_000;

/**
 * Google draws a stand-in first, and beside it an empty frame from accounts.google.com. When
 * the frame has loaded, Google removes the stand-in and gives the frame a size: that is the
 * button. If it never does, for example when this address isn't on the client's list, Google
 * tells us nothing, so we say so after a while.
 *
 * Our Content Security Policy blocks the stand-in's inline styles, which would show it as one
 * giant logo, so the styles hide the stand-in. Nothing may hide the frame or anything around
 * it, here or in the styles: browsers pause a hidden frame from another site, Google's script
 * then never hears that the button is ready, and nobody can sign in.
 */
function GoogleButton(props: {
  clientId: string;
  sessions: SessionManager;
  onCredential: (credential: string) => void;
  onMissing?: ((why: GoogleMissing) => void) | undefined;
}) {
  const el = useRef<HTMLDivElement>(null);
  const [drawn, setDrawn] = useState(false);
  const [late, setLate] = useState(false);
  const { clientId, sessions } = props;
  // Callbacks change each render; the button is drawn once.
  const latest = useRef(props);
  latest.current = props;
  const told = useRef(false);
  const missing = useCallback((why: GoogleMissing) => {
    setLate(true);
    if (told.current) return;
    told.current = true;
    latest.current.onMissing?.(why);
  }, []);
  useEffect(() => {
    const box = el.current;
    if (!box) return;
    const there = () => (box.querySelector("iframe")?.offsetHeight ?? 0) > 0;
    const look = () => setDrawn(there());
    // Told about each change Google makes, in a background tab too.
    const changes = new MutationObserver(look);
    changes.observe(box, { childList: true, subtree: true, attributeFilter: ["style"] });
    const timer = setTimeout(() => {
      if (there()) look();
      else missing("no_button");
    }, GOOGLE_LIMIT_MS);
    return () => {
      changes.disconnect();
      clearTimeout(timer);
    };
  }, [missing]);
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      // Unless one of our two requests fails, it is Google's script that wouldn't draw.
      let why: GoogleMissing = "no_button";
      try {
        // The nonce first: Google puts it in the ID token, and the server checks it against
        // the cookie it set just now, so the token only works in this browser.
        const [nonce] = await Promise.all([
          sessions.googleNonce().catch((err: unknown) => {
            why = "no_nonce";
            throw err;
          }),
          loadScript(GSI_SCRIPT).catch((err: unknown) => {
            why = "no_script";
            throw err;
          }),
        ]);
        const id = window.google?.accounts.id;
        if (cancelled || !el.current || !id) return;
        id.initialize({
          client_id: clientId,
          callback: (r) => latest.current.onCredential(r.credential),
          nonce,
          use_fedcm_for_button: true,
          ux_mode: "popup",
          context: "signin",
        });
        id.renderButton(el.current, {
          type: "standard",
          // What you act with is the opposite of the page (ADR 0005), Google's button too.
          theme: isDark(
            document.documentElement,
            matchMedia("(prefers-color-scheme: dark)").matches,
          )
            ? "outline"
            : "filled_black",
          size: "large",
          text: "continue_with",
          shape: "pill",
          logo_alignment: "left",
          width: Math.min(400, el.current.clientWidth || 320),
        });
      } catch {
        if (!cancelled) missing(why);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [clientId, sessions, missing]);
  return (
    <>
      {late && !drawn && (
        <p className="inline-error" role="alert">
          Google sign-in didn’t load. Reload this page. If you use an ad blocker, turn it off for
          this site.
        </p>
      )}
      <div className="google-button" data-missing={late && !drawn ? "" : undefined}>
        {!drawn && !late && <p role="status">Loading Google sign-in…</p>}
        <div ref={el} />
      </div>
    </>
  );
}

/**
 * Starts loading Google's script when someone reaches for Sign in, so the button is nearly
 * there when the dialog opens. Not before that: nothing of Google's loads for a visitor who
 * never goes to sign in.
 */
export function warmGoogleSignIn(): void {
  if (GOOGLE_CLIENT_ID && navigator.onLine) void loadScript(GSI_SCRIPT).catch(() => {});
}

let loading: Promise<void> | null = null;
function loadScript(src: string): Promise<void> {
  loading ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      loading = null;
      reject(new Error("script failed to load"));
    };
    document.head.append(s);
  });
  return loading;
}
