import { whatToDo } from "@prism/client";
import { useState } from "react";
import { appAddressWith, type Handoff, handOff } from "../data/app-handoff";
import type { SessionManager } from "../data/session";

/**
 * Opened by the phone app in the system's sign-in browser, after this browser is signed in.
 * It asks before handing the account to the app, and says to go on only if the person started
 * this from Prism: a link to this page from anyone else must not quietly sign them in.
 */
export function AppSignIn(props: { sessions: SessionManager; handoff: Handoff | null }) {
  const [state, setState] = useState<"ask" | "busy" | "error">("ask");
  const [address, setAddress] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const { sessions, handoff } = props;

  if (!handoff) {
    return (
      <Frame title="This link doesn't work">
        <p>Open Prism on your phone and tap Continue with Google again.</p>
      </Frame>
    );
  }

  const go = async () => {
    setState("busy");
    try {
      const next = await handOff(handoff, { getToken: () => sessions.getToken() });
      setAddress(next);
      location.assign(next);
    } catch (err) {
      setMessage(
        err instanceof Error && err.message === "not_allowed"
          ? "This link didn't come from the Prism app, so it can't sign in."
          : err instanceof Error && err.message === "signed_out"
            ? "Please sign in again to continue."
            : `That didn’t work. ${whatToDo(err)}`,
      );
      setState("error");
    }
  };

  if (address) {
    return (
      <Frame title="Signed in">
        <p>Prism opens by itself. If it doesn’t, use this button within a minute.</p>
        {/* Some browsers only open an app from a tap. */}
        <a className="btn" href={address}>
          Open Prism
        </a>
      </Frame>
    );
  }

  return (
    <Frame title="Sign in to Prism on this phone?">
      <p>
        {handoff.redirect.startsWith("exp://")
          ? "A test version of Prism, running in Expo Go, will open with your account."
          : "The Prism app will open with your account, threads and drafts."}
      </p>
      <p className="terms">
        Only continue if you just tapped “Continue with Google” in the Prism app.
      </p>
      {message && (
        <p className="inline-error" role="alert">
          {message}
        </p>
      )}
      <div className="ways">
        <button type="button" className="btn" disabled={state === "busy"} onClick={() => void go()}>
          Continue
        </button>
        <button
          type="button"
          className="btn-quiet"
          disabled={state === "busy"}
          onClick={() => location.assign(appAddressWith(handoff.redirect, { error: "cancelled" }))}
        >
          Cancel
        </button>
      </div>
    </Frame>
  );
}

function Frame(props: { title: string; children: React.ReactNode }) {
  return (
    <main className="sign-in" aria-labelledby="app-sign-in-title">
      <p className="brand">Prism</p>
      <div className="sign-in-card">
        <h1 id="app-sign-in-title">{props.title}</h1>
        {props.children}
      </div>
    </main>
  );
}
