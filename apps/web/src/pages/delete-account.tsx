import { AccountApi } from "@prism/client";
import { openBrowserDb } from "@prism/db-web";
import type { AccountInfo } from "@prism/protocol";
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { SignInWays } from "../components/sign-in";
import { API_URL } from "../data/config";
import { type Account, SessionManager, SignedOutError } from "../data/session";

/**
 * Deletes an account without the app (Google Play and the App Store require such a page). The
 * page itself is plain HTML; this adds the part that needs signing in.
 */
const sessions = new SessionManager();
const api = new AccountApi({ url: API_URL, getToken: () => sessions.getToken() });
let opened: { userId: string; wipe: () => Promise<void> } | null = null;
sessions.onAccountDeleted(async () => {
  const account = sessions.account();
  if (!account) return;
  opened ??= { userId: account.userId, wipe: () => openBrowserDb(account.userId).wipe() };
  await opened.wipe();
});

function DeleteAccount() {
  const [account, setAccount] = useState<Account | null>(() => sessions.account());
  const [info, setInfo] = useState<AccountInfo | null>(null);
  const [state, setState] = useState<"ready" | "deleting" | "failed" | "done">(() =>
    new URLSearchParams(location.search).has("done") ? "done" : "ready",
  );

  useEffect(() => {
    if (!account || state === "done") return;
    api.info().then(setInfo, (err: unknown) => {
      // Signed out elsewhere: ask for the sign-in instead.
      if (err instanceof SignedOutError) setAccount(null);
    });
  }, [account, state]);

  if (state === "done") {
    return (
      <section className="page-panel" role="status">
        <h2>Your account is deleted</h2>
        <p>You’re signed out on every device. Thank you for trying Prism.</p>
      </section>
    );
  }

  if (!account) {
    return (
      <section className="page-panel" aria-labelledby="delete-sign-in">
        <h2 id="delete-sign-in">Delete it here</h2>
        <p>Sign in to the account you want to delete. Nothing is deleted until you confirm.</p>
        <SignInWays sessions={sessions} onSignedIn={setAccount} />
      </section>
    );
  }

  const remove = async () => {
    setState("deleting");
    try {
      await api.deleteAccount();
      await sessions.accountDeleted();
      setState("done");
    } catch {
      setState("failed");
    }
  };

  return (
    <section className="page-panel" aria-labelledby="delete-confirm">
      <h2 id="delete-confirm">Delete it here</h2>
      <p aria-live="polite">
        {info
          ? `You’re signed in as ${info.email ?? "a development account"}.`
          : "You’re signed in. Checking which account this is."}
      </p>
      <p>This deletes the account and everything in it for good. It can’t be undone.</p>
      {state === "failed" && (
        <p className="inline-error" role="alert">
          Your account wasn’t deleted. Check your connection and try again.
        </p>
      )}
      <div className="ways">
        <button
          type="button"
          className="btn btn-ink"
          disabled={!info || state === "deleting"}
          onClick={() => void remove()}
        >
          {state === "deleting" ? "Deleting" : "Delete for good"}
        </button>
        <button
          type="button"
          className="btn"
          disabled={state === "deleting"}
          onClick={() =>
            void sessions
              .signOut()
              .catch(() => {})
              .then(() => setAccount(null))
          }
        >
          Use a different account
        </button>
      </div>
    </section>
  );
}

const el = document.getElementById("delete-here");
if (el) {
  createRoot(el).render(
    <StrictMode>
      <DeleteAccount />
    </StrictMode>,
  );
}
