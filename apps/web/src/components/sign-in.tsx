import { whatToDo } from "@prism/client";
import { PAGES } from "@prism/protocol";
import { useEffect, useRef, useState } from "react";
import type { Account, SessionManager } from "../data/session";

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
export function SignIn(props: { sessions: SessionManager; onSignedIn: (a: Account) => void }) {
  return (
    <main className="sign-in" aria-labelledby="sign-in-title">
      <p className="brand">Prism</p>
      <div className="sign-in-card">
        <h1 className="sign-in-lede">Ask Claude. Keep every answer, on your phone and the web.</h1>
        <h2 id="sign-in-title">Sign in or create an account</h2>
        <SignInWays {...props} />
        <p className="terms">
          By continuing you confirm you are 18 or over and accept the{" "}
          <a href={PAGES.terms}>Terms</a>. Read how we handle your data in the{" "}
          <a href={PAGES.privacy}>Privacy policy</a>.
        </p>
      </div>
    </main>
  );
}

/** The buttons themselves, with what went wrong. Also on the page that deletes an account. */
export function SignInWays(props: { sessions: SessionManager; onSignedIn: (a: Account) => void }) {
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

/** Taller than any Google button. Its unstyled placeholder is as tall as the page is wide. */
const TALLEST_BUTTON = 80;
const GOOGLE_LIMIT_MS = 10_000;

/**
 * Google first draws a placeholder with inline styles, which our Content Security Policy
 * blocks, so it shows as one giant logo. It then swaps in the real button, or never does, for
 * example when this address isn't on the client's list. It tells us neither. So the space is
 * kept, and what Google drew is shown once it has the size of a button.
 */
function GoogleButton(props: {
  clientId: string;
  sessions: SessionManager;
  onCredential: (credential: string) => void;
}) {
  const el = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [late, setLate] = useState(false);
  const { clientId, sessions } = props;
  // Callbacks change each render; the button is drawn once.
  const latest = useRef(props);
  latest.current = props;
  useEffect(() => {
    if (!el.current) return;
    const sized = new ResizeObserver(([entry]) => {
      const height = entry?.contentRect.height ?? 0;
      setReady(height > 0 && height <= TALLEST_BUTTON);
    });
    sized.observe(el.current);
    const timer = setTimeout(() => setLate(true), GOOGLE_LIMIT_MS);
    return () => {
      sized.disconnect();
      clearTimeout(timer);
    };
  }, []);
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        // The nonce first: Google puts it in the ID token, and the server checks it against
        // the cookie it set just now, so the token only works in this browser.
        const [nonce] = await Promise.all([sessions.googleNonce(), loadScript(GSI_SCRIPT)]);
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
          theme: matchMedia("(prefers-color-scheme: dark)").matches ? "filled_black" : "outline",
          size: "large",
          text: "continue_with",
          shape: "rectangular",
          logo_alignment: "left",
          width: Math.min(400, el.current.clientWidth || 320),
        });
      } catch {
        if (!cancelled) setLate(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [clientId, sessions]);
  return (
    <>
      {late && !ready && (
        <p className="inline-error" role="alert">
          Google sign-in didn’t load. Check your connection, then reload this page.
        </p>
      )}
      <div className="google-button" data-waiting={ready ? undefined : late ? "late" : ""}>
        {!ready && !late && <p role="status">Loading Google sign-in…</p>}
        <div ref={el} />
      </div>
    </>
  );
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
