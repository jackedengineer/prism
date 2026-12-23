import { companiesOf, isAllowed, whatToDo } from "@prism/client";
import { useAnswering } from "@prism/client/react";
import { PAGES, SUPPORT_EMAIL } from "@prism/protocol";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useApp } from "../app-context";
import { signedInAs, useSignOut, useWho } from "../components/account";
import { CompanyFacts, CompanyLinks } from "../components/company-facts";
import { Dialog } from "../components/dialog";
import { Icon } from "../components/icon";
import { Topbar } from "../components/topbar";

/** Settings (brief B13): who is signed in, who gets messages, help, and the way out. */
export function SettingsScreen() {
  return (
    <main className="settings">
      <Topbar>
        <Link to="/" className="btn-quiet back-link">
          <Icon name="back" small />
          Home
        </Link>
      </Topbar>
      <div className="settings-column">
        <h1>Settings</h1>
        <Account />
        <Companies />
        <section aria-labelledby="set-help">
          <h2 id="set-help">Help and policies</h2>
          <ul className="settings-links">
            <li>
              <a href={`mailto:${SUPPORT_EMAIL}`}>Write to us: {SUPPORT_EMAIL}</a>
            </li>
            <li>
              <a href={PAGES.support}>Help</a>
            </li>
            <li>
              <a href={PAGES.privacy}>Privacy policy</a>
            </li>
            <li>
              <a href={PAGES.terms}>Terms</a>
            </li>
          </ul>
        </section>
        <DeleteAccount />
      </div>
    </main>
  );
}

function Account() {
  const { who, unreachable } = useWho();
  const out = useSignOut();
  return (
    <section aria-labelledby="set-account">
      <h2 id="set-account">Account</h2>
      <p aria-live="polite">
        {who
          ? signedInAs(who)
          : unreachable
            ? "You’re signed in. Connect to see which account this is."
            : "Checking which account this is"}
      </p>
      <button type="button" className="btn" disabled={out.busy} onClick={out.ask}>
        {out.busy ? "Signing out" : "Sign out"}
      </button>
      {out.dialog}
    </section>
  );
}

function Companies() {
  const { log } = useApp();
  const { options, disallowCompany } = useAnswering();
  const companies = companiesOf(options?.models ?? []);
  if (!options || companies.length === 0) return null;
  return (
    <section aria-labelledby="set-companies">
      <h2 id="set-companies">AI companies</h2>
      <p>Your messages go to a company only after you allow it.</p>
      {companies.map((c) => {
        const allowed = isAllowed(options, c);
        return (
          <div key={c.id} className="company">
            <h3>{c.name}</h3>
            <p>
              {allowed
                ? "Can receive your messages."
                : "Not allowed. Prism asks you before anything is sent."}
            </p>
            {allowed && (
              <button
                type="button"
                className="btn"
                onClick={() =>
                  void disallowCompany(c.id).catch((err: unknown) =>
                    log.error("models.save_failed", { err }),
                  )
                }
              >
                Stop sending to {c.name}
              </button>
            )}
            <details>
              <summary>What {c.name} gets</summary>
              <CompanyFacts company={c} />
              <CompanyLinks company={c} />
            </details>
          </div>
        );
      })}
    </section>
  );
}

function DeleteAccount() {
  const { deleteAccount, log } = useApp();
  const [state, setState] = useState<"idle" | "asking" | "deleting" | "failed">("idle");
  const [advice, setAdvice] = useState("");
  const remove = async () => {
    setState("deleting");
    try {
      await deleteAccount();
    } catch (err) {
      log.warn("account.delete_failed", { err });
      setAdvice(whatToDo(err));
      setState("failed");
    }
  };
  return (
    <section aria-labelledby="set-delete">
      <h2 id="set-delete">Delete account</h2>
      <p>
        Deletes your account, threads and settings for good, on every device.{" "}
        <a href={PAGES.deleteAccount}>What is deleted, and when</a>
      </p>
      <button type="button" className="btn" onClick={() => setState("asking")}>
        Delete account
      </button>
      {state !== "idle" && (
        <Dialog
          title="Delete your account?"
          onClose={() => state !== "deleting" && setState("idle")}
        >
          <p>
            This deletes your threads, settings and sign-in details for good, on every device. It
            can’t be undone, and we can’t get anything back for you.
          </p>
          {state === "failed" && (
            <p className="inline-error" role="alert">
              Your account wasn’t deleted. {advice}
            </p>
          )}
          <div className="ask-yes">
            <button
              type="button"
              className="btn btn-ink"
              disabled={state === "deleting"}
              onClick={() => void remove()}
            >
              {state === "deleting" ? "Deleting" : "Delete for good"}
            </button>
            <button
              type="button"
              className="btn"
              disabled={state === "deleting"}
              onClick={() => setState("idle")}
            >
              Keep my account
            </button>
          </div>
        </Dialog>
      )}
    </section>
  );
}
