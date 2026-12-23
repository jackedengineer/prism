import {
  AccountApi,
  Actions,
  carry,
  openGuestWorkspace,
  StreamRegistry,
  Telemetry,
  Timings,
  whatToDo,
} from "@prism/client";
import { AnsweringProvider, WorkspaceProvider } from "@prism/client/react";
import { consoleSink, createLogger } from "@prism/observability";
import { PAGES } from "@prism/protocol";
import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { onCLS, onINP, onLCP } from "web-vitals";
import { AppProvider, type AppServices } from "./app-context";
import { GuestProvider } from "./components/guest";
import { Opening } from "./components/opening";
import { PermissionDialog } from "./components/permission-dialog";
import { type GoogleMissing, SignIn } from "./components/sign-in";
import { boot } from "./data/boot";
import { API_URL, SENTRY_DSN } from "./data/config";
import { BufferedReporter, startSentry } from "./data/error-reporting";
import { GOOGLE_RETURN_PATH, takeGoogleReturn } from "./data/google-redirect";
import { eraseLeftovers } from "./data/leftovers";
import { type Account, SessionManager } from "./data/session";
import { forget } from "./data/who";
import { router } from "./router";
import "./styles/fonts.css";
import "./styles/app.css";

const root = document.getElementById("root");
if (!root) throw new Error("#root missing from index.html");

// Back from Google's own sign-in page (ADR 0008). Before anything else looks at the address:
// the token after the # is taken out of it, and the address becomes the page they left.
const fromGoogle =
  location.pathname === GOOGLE_RETURN_PATH
    ? takeGoogleReturn(location.hash || location.search, sessionStorage)
    : null;
if (location.pathname === GOOGLE_RETURN_PATH)
  history.replaceState(null, "", fromGoogle?.next ?? "/");

// Errors are taken from the very start and sent once Sentry has loaded, after the first screen.
const reporter = new BufferedReporter();
let sending: Promise<void> | null = null;
const early = (e: ErrorEvent | PromiseRejectionEvent) =>
  reporter.capture("reason" in e ? e.reason : e.error, { event: "web.uncaught" });
window.addEventListener("error", early);
window.addEventListener("unhandledrejection", early);

/** Set by signing out here, read once by the page that follows. */
const LEFT_KEY = "prism.left";
const justLeft = sessionStorage.getItem(LEFT_KEY) !== null;
sessionStorage.removeItem(LEFT_KEY);

/** What drew the first screen, kept so the app can be drawn in the same place. */
let screen: Root | null = null;

/** The id the interface is given while nobody is signed in. It is never sent anywhere. */
const NOBODY = "00000000-0000-0000-0000-000000000000";

const sessions = new SessionManager();
// Signed out here or in another tab, signed in as someone else, or the server ended the
// session: start again.
sessions.onSignedOut((why) => {
  forget(localStorage);
  location.replace(why === "account_deleted" ? `${PAGES.deleteAccount}?done` : "/");
});
window.addEventListener("storage", () => {
  if (sessions.changedElsewhere()) location.replace("/");
});
await eraseLeftovers(sessions);

/** Signed in on Google's page a moment ago: nobody is asked to sign in again. */
let arrived: Account | null = null;
/** That sign-in came back and didn't finish: said where they can try again. */
let returnProblem: string | null = null;
if (fromGoogle) {
  // What they had typed is theirs whatever Google answered.
  if (fromGoogle.carried) {
    carry.keep(fromGoogle.carried.text);
    carry.thenSend(fromGoogle.credential !== null && fromGoogle.carried.send);
  }
  if (fromGoogle.credential !== null) {
    try {
      // The app's frame from index.html is on screen meanwhile.
      arrived = await sessions.signInWithGoogle(fromGoogle.credential);
    } catch (err) {
      carry.thenSend(false);
      returnProblem = `That didn’t work. ${whatToDo(err)}`;
    }
  } else if (!fromGoogle.cancelled) {
    returnProblem = "That didn’t work. Google didn’t finish signing you in. Try again.";
    // Not something a person did: heard of, so a broken set-up doesn't stay quiet.
    reporter.capture(new Error("Google's sign-in page answered with an error"), {
      event: "web.sign_in.google_return_failed",
    });
  }
  // A page of ours that is its own document (deleting an account) takes over from here.
  if (!isAppPath(location.pathname)) {
    location.replace(fromGoogle.next);
    await new Promise(() => {});
  }
}
// The phone app's sign-in page. It always asks for a fresh sign-in, even when this browser is
// signed in, so a link from someone else can't quietly hand them the account; the server
// also refuses a web session older than five minutes.
if (location.pathname === "/app-sign-in") {
  if (!arrived) await signInFirst(root, sessions, false, returnProblem);
  const [{ AppSignIn }, { parseHandoff }] = await Promise.all([
    import("./components/app-sign-in"),
    import("./data/app-handoff"),
  ]);
  createRoot(root).render(
    <StrictMode>
      <AppSignIn sessions={sessions} handoff={parseHandoff(location.search)} />
    </StrictMode>,
  );
  await new Promise(() => {}); // this page is all there is; the app below doesn't start
}

// Nobody signed in: the interface itself is the first screen, and signing in is one press
// away in it (ADR 0006, decision 10). It stays on screen until the account's data is open.
const account = sessions.account() ?? (await asGuest(root, sessions, justLeft, returnProblem));
const opening = bootOrExplain(root, sessions, account);
sessions.onAccountDeleted(async () => (await opening).db.wipe());
const app = await opening;
const telemetry = new Telemetry({
  url: `${API_URL}/v1/telemetry`,
  getToken: () => app.sessions.getToken(),
});
// A closing or hidden page sends what is waiting (keepalive lets the request finish).
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") void telemetry.flush();
});
window.addEventListener("pagehide", () => void telemetry.flush());
onLCP((m) => telemetry.record("lcp_ms", m.value));
onINP((m) => telemetry.record("inp_ms", m.value));
onCLS((m) => telemetry.record("cls", m.value));

const timings = new Timings((name, value) => telemetry.record(name, value));
const accountApi = new AccountApi({ url: API_URL, getToken: () => app.sessions.getToken() });
const services: AppServices = {
  account: accountApi,
  userId: app.session.userId,
  workspaceId: app.session.workspaceId,
  actions: new Actions(app.workspace, app.session.deviceId, Date.now, timings),
  timings,
  streams: new StreamRegistry({
    url: (runId) => `${API_URL}/v1/runs/${runId}/events`,
    getToken: () => app.sessions.getToken(),
    onTokenRefused: () => app.sessions.invalidate(),
  }),
  deviceId: app.session.deviceId,
  log: app.log,
  /** Removes this account's data from the browser, then ends the session. */
  signOut: async () => {
    try {
      await sessions.erase(() => app.db.wipe());
    } catch (err) {
      app.log.warn("auth.wipe_failed", { err });
    }
    // Said once, on the page this ends at.
    sessionStorage.setItem(LEFT_KEY, "1");
    await sessions.signOut().catch(() => location.replace("/"));
  },
  deleteAccount: async () => {
    await accountApi.deleteAccount(app.session.userId);
    await sessions.accountDeleted();
  },
};

// The router works out its first screen before anything is drawn. Drawn first, it shows
// nothing for a frame: an empty screen between the frame and the app.
await router.load();

// Whatever was on screen before, the app is drawn in its place in one step: no empty screen
// between. Keyed, so nothing of the signed-out interface carries over by accident.
(screen ?? createRoot(root)).render(
  <StrictMode>
    <WorkspaceProvider key="member" workspace={app.workspace}>
      <AppProvider services={services}>
        <AnsweringProvider
          actions={services.actions}
          renderRequest={(r) => <PermissionDialog key={r.company.id} request={r} />}
        >
          <RouterProvider router={router} />
        </AnsweringProvider>
      </AppProvider>
    </WorkspaceProvider>
  </StrictMode>,
);

// Started: the first screen has been drawn with this device's data.
requestAnimationFrame(() => telemetry.record("app_start_ms", performance.now()));

void sendErrors();

/**
 * Loads Sentry, once, and sends what was captured. It waits for the first screen, so it never
 * slows start-up, unless the sign-in page has something to report.
 */
function sendErrors(): Promise<void> {
  if (!SENTRY_DSN) return Promise.resolve();
  sending ??= startSentry(
    {
      dsn: SENTRY_DSN,
      environment: import.meta.env.MODE,
      release: import.meta.env.VITE_RELEASE,
    },
    reporter,
  ).then(
    () => {
      // Sentry catches uncaught errors itself from here on.
      window.removeEventListener("error", early);
      window.removeEventListener("unhandledrejection", early);
    },
    () => {
      // It didn't load (offline, or blocked). What was captured is kept for the next try.
      sending = null;
    },
  );
  return sending;
}

/** The phone app's sign-in page: show sign-in until someone has signed in, afresh. */
/** True for the addresses this document serves; the policy and delete-account pages are their own. */
function isAppPath(path: string): boolean {
  return !Object.values(PAGES).some((p) => path === p || path.startsWith(`${p}/`));
}

function signInFirst(
  el: HTMLElement,
  sessions: SessionManager,
  signedOut = false,
  problem: string | null = null,
): Promise<Account> {
  return new Promise((resolve) => {
    const page = createRoot(el);
    screen = page;
    page.render(
      <StrictMode>
        <SignIn
          sessions={sessions}
          signedOut={signedOut}
          problem={problem}
          onSignedIn={(a) => {
            // The app's frame stays on screen while this device's data is opened.
            page.render(
              <StrictMode>
                <Opening />
              </StrictMode>,
            );
            resolve(a);
          }}
          onGoogleMissing={googleMissing}
        />
      </StrictMode>,
    );
  });
}

/** Nobody can sign in, so nobody would reach the place where reporting starts. */
function googleMissing(why: GoogleMissing): void {
  reporter.capture(new Error("Google's sign-in button didn't show"), {
    event: "web.sign_in.google_missing",
    code: why,
  });
  void sendErrors();
}

/**
 * Nobody is signed in on this browser: draw the interface over a workspace that holds nothing,
 * and resolve once someone has signed in through it. The interface stays on screen after that;
 * the caller draws the account's own over it when it is ready.
 */
async function asGuest(
  el: HTMLElement,
  sessions: SessionManager,
  signedOut: boolean,
  problem: string | null,
): Promise<Account> {
  const log = createLogger({
    service: "web",
    sink: consoleSink,
    level: import.meta.env.DEV ? "debug" : "warn",
    reporter,
  });
  const workspace = await openGuestWorkspace(log);
  const nobody = () => Promise.reject(new Error("nobody is signed in"));
  const timings = new Timings(() => {});
  const guest: AppServices = {
    account: new AccountApi({ url: API_URL, getToken: nobody }),
    userId: NOBODY,
    workspaceId: NOBODY,
    deviceId: NOBODY,
    actions: new Actions(workspace, NOBODY, Date.now, timings),
    timings,
    streams: new StreamRegistry({
      url: (runId) => `${API_URL}/v1/runs/${runId}/events`,
      getToken: nobody,
      onTokenRefused: () => {},
    }),
    log,
    signOut: async () => {},
    deleteAccount: nobody,
  };
  await router.load();
  return new Promise((resolve) => {
    const page = createRoot(el);
    screen = page;
    page.render(
      <StrictMode>
        <WorkspaceProvider key="guest" workspace={workspace}>
          <AppProvider services={guest}>
            <AnsweringProvider actions={guest.actions} renderRequest={() => null}>
              <GuestProvider
                sessions={sessions}
                problem={problem}
                signedOut={signedOut}
                onSignedIn={resolve}
                onGoogleMissing={googleMissing}
              >
                <RouterProvider router={router} />
              </GuestProvider>
            </AnsweringProvider>
          </AppProvider>
        </WorkspaceProvider>
      </StrictMode>,
    );
    // The first screen is drawn: errors on it are heard of, signed in or not.
    requestAnimationFrame(() => void sendErrors());
  });
}

async function bootOrExplain(
  el: HTMLElement,
  sessions: SessionManager,
  account: Account,
): ReturnType<typeof boot> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await boot(sessions, account, reporter);
    } catch {
      screen?.unmount();
      screen = null;
      el.innerHTML = "";
      const p = document.createElement("p");
      p.className = "boot-error";
      p.textContent = "Prism couldn't start. Trying again.";
      el.append(p);
      await new Promise((r) => setTimeout(r, Math.min(30_000, 1_000 * 2 ** attempt)));
    }
  }
}
