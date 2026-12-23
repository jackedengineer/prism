import { companiesOf, isAllowed, whatToDo } from "@prism/client";
import { useAnswering } from "@prism/client/react";
import { PAGES, SUPPORT_EMAIL } from "@prism/protocol";
import { Link } from "@tanstack/react-router";
import { type ReactNode, useEffect, useState } from "react";
import { useApp } from "../app-context";
import { signedInAs, useSignOut, useWho } from "../components/account";
import { useAllowance } from "../components/allowance";
import { CompanyFacts, CompanyLinks } from "../components/company-facts";
import { Dialog } from "../components/dialog";
import { useGuest } from "../components/guest";
import { Icon } from "../components/icon";
import { Topbar } from "../components/topbar";
import { allowanceView } from "../data/allowance";
import { applyTheme, readTheme, saveTheme, THEME_KEY, THEMES, type Theme } from "../data/theme";
import { initialOf } from "../data/who";

const MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
const MOD = MAC ? "⌘" : "Ctrl";

/**
 * Settings (brief B13; ADR 0006, decision 13). One column of groups; in each, what a thing is
 * on the left and the one control for it on the right. Nothing here has a Save button: a
 * choice applies as it is made.
 */
export function SettingsScreen() {
  const guest = useGuest();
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
        {guest ? <NoAccount /> : <Account />}
        {!guest && <Usage />}
        <Appearance />
        {!guest && <Companies />}
        <Keys />
        <Group id="set-help" title="Help and policies">
          <LinkRow href={`mailto:${SUPPORT_EMAIL}`} title={`Write to us: ${SUPPORT_EMAIL}`} />
          <LinkRow href={PAGES.support} title="Help" />
          <LinkRow href={PAGES.privacy} title="Privacy policy" />
          <LinkRow href={PAGES.terms} title="Terms" />
        </Group>
        {!guest && <DeleteAccount />}
      </div>
    </main>
  );
}

/** A named group of rows, ruled off from the next. */
function Group(props: { id: string; title: string; note?: string; children: ReactNode }) {
  return (
    <section aria-labelledby={props.id}>
      <h2 id={props.id}>{props.title}</h2>
      {props.note && <p className="set-note">{props.note}</p>}
      <div className="set-rows">{props.children}</div>
    </section>
  );
}

/** What it is on the left, the one thing to do about it on the right. */
function Row(props: {
  title: ReactNode;
  about?: ReactNode;
  lead?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="set-row">
      {props.lead}
      <div className="set-what">
        <p className="set-title">{props.title}</p>
        {props.about && <p className="set-about">{props.about}</p>}
      </div>
      {props.children && <div className="set-do">{props.children}</div>}
    </div>
  );
}

function LinkRow(props: { href: string; title: string }) {
  return (
    <a className="set-row set-link" href={props.href}>
      <span className="set-title">{props.title}</span>
      <Icon name="forward" small />
    </a>
  );
}

function Account() {
  const { who, unreachable } = useWho();
  const out = useSignOut();
  return (
    <Group id="set-account" title="Account">
      <Row
        lead={
          <span className="avatar" aria-hidden="true">
            {initialOf(who) ?? <Icon name="person" small />}
          </span>
        }
        title={
          <span aria-live="polite">
            {who
              ? signedInAs(who)
              : unreachable
                ? "You’re signed in. Connect to see which account this is."
                : "Checking which account this is"}
          </span>
        }
        about={who?.provider === "google" ? "With Google" : undefined}
      >
        <button type="button" className="btn" disabled={out.busy} onClick={out.ask}>
          {out.busy ? "Signing out" : "Sign out"}
        </button>
      </Row>
      {out.dialog}
    </Group>
  );
}

function NoAccount() {
  const guest = useGuest();
  return (
    <Group id="set-account" title="Account">
      <Row
        title="You’re not signed in"
        about="Sign in to keep your threads, on your phone and the web."
      >
        <button type="button" className="btn btn-ink" onClick={() => guest?.signIn("button")}>
          Sign in
        </button>
      </Row>
    </Group>
  );
}

/**
 * Today's allowance: a bar and the share that is used, as the server counts it. No amount of
 * money: an answer's cost is on its receipt.
 */
function Usage() {
  const allowance = useAllowance();
  const today = allowance?.today;
  const view = today ? allowanceView(today, Date.now()) : null;
  return (
    <Group id="set-usage" title="Usage">
      <div className="set-row usage">
        <div className="set-what">
          <p className="set-title" id="set-usage-what">
            Today’s usage
          </p>
        </div>
        <p className="usage-figure" aria-live="polite">
          {view?.figure}
        </p>
        {view && (
          // biome-ignore lint/a11y/useSemanticElements: a <meter> can't be drawn the same in every browser.
          <div
            className="meter"
            role="meter"
            aria-labelledby="set-usage-what"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={view.percent}
            aria-valuetext={`${view.figure}. ${view.sentence}`}
            data-state={view.state}
          >
            <span style={{ transform: `scaleX(${view.percent / 100})` }} />
          </div>
        )}
        <p className="set-about usage-about">
          {view
            ? view.sentence
            : allowance?.unreachable
              ? "Connect to see what you’ve used today."
              : "\u00a0"}
        </p>
      </div>
    </Group>
  );
}

const THEME_NAME: Record<Theme, string> = { system: "Device", light: "Light", dark: "Dark" };

/** Light, dark, or the device's own. Applied as it is chosen, here and in other tabs. */
function Appearance() {
  const [theme, setTheme] = useState<Theme>(() => readTheme(localStorage));
  useEffect(() => {
    const other = (e: StorageEvent) => {
      if (e.key !== null && e.key !== THEME_KEY) return;
      const now = readTheme(localStorage);
      applyTheme(document.documentElement, now);
      setTheme(now);
    };
    window.addEventListener("storage", other);
    return () => window.removeEventListener("storage", other);
  }, []);
  const choose = (t: Theme) => {
    setTheme(t);
    saveTheme(localStorage, t);
    applyTheme(document.documentElement, t);
  };
  return (
    <Group id="set-look" title="Appearance">
      <Row title="Theme" about="Kept on this browser.">
        <fieldset className="seg" data-at={THEMES.indexOf(theme)}>
          <legend className="sr-only">Theme</legend>
          {THEMES.map((t) => (
            <label key={t}>
              <input
                type="radio"
                name="theme"
                value={t}
                checked={theme === t}
                onChange={() => choose(t)}
              />
              <span>{THEME_NAME[t]}</span>
            </label>
          ))}
        </fieldset>
      </Row>
    </Group>
  );
}

function Companies() {
  const { log } = useApp();
  const { options, disallowCompany } = useAnswering();
  const companies = companiesOf(options?.models ?? []);
  if (!options || companies.length === 0) return null;
  return (
    <Group
      id="set-companies"
      title="AI companies"
      note="Your messages go to a company only after you allow it."
    >
      {companies.map((c) => {
        const allowed = isAllowed(options, c);
        return (
          <div key={c.id} className="company">
            <Row
              title={<h3>{c.name}</h3>}
              about={
                allowed
                  ? "Can receive your messages."
                  : "Not allowed. Prism asks you before anything is sent."
              }
            >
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
            </Row>
            <details>
              <summary>What {c.name} gets</summary>
              <CompanyFacts company={c} />
              <CompanyLinks company={c} />
            </details>
          </div>
        );
      })}
    </Group>
  );
}

const KEYS: readonly { does: string; keys: readonly string[] }[] = [
  { does: "Send", keys: ["Enter"] },
  { does: "New line", keys: ["Shift", "Enter"] },
  { does: "New thread", keys: [MOD, "Shift", "O"] },
  { does: "Hide or show threads", keys: [MOD, "B"] },
  { does: "Stop an answer", keys: ["Esc"] },
  { does: "Select the last message", keys: ["Esc"] },
  { does: "Next or previous message", keys: ["J", "K"] },
  { does: "Copy the selected message", keys: ["C"] },
];

/** The keys, for a window with a keyboard. On a touch screen there is nothing to list. */
function Keys() {
  return (
    <section aria-labelledby="set-keys" className="set-keys">
      <h2 id="set-keys">Keyboard</h2>
      <dl className="set-rows">
        {KEYS.map((k) => (
          <div key={k.does} className="set-row">
            <dt className="set-title">{k.does}</dt>
            <dd>
              {k.keys.map((key) => (
                <kbd key={key}>{key}</kbd>
              ))}
            </dd>
          </div>
        ))}
      </dl>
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
    <Group id="set-delete" title="Delete account">
      <Row
        title="Delete your account"
        about={
          <>
            Deletes your account, threads and settings for good, on every device.{" "}
            <a href={PAGES.deleteAccount}>What is deleted, and when</a>
          </>
        }
      >
        <button type="button" className="btn" onClick={() => setState("asking")}>
          Delete account
        </button>
      </Row>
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
    </Group>
  );
}
