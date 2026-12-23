import { AccountApi, Actions, StreamRegistry, Telemetry, Timings } from "@prism/client";
import { AnsweringProvider, WorkspaceProvider } from "@prism/client/react";
import { PAGES } from "@prism/protocol";
import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { onCLS, onINP, onLCP } from "web-vitals";
import { AppProvider } from "./app-context";
import { Opening } from "./components/opening";
import { PermissionDialog } from "./components/permission-dialog";
import { SignIn } from "./components/sign-in";
import { boot } from "./data/boot";
import { API_URL, SENTRY_DSN } from "./data/config";
import { BufferedReporter, startSentry } from "./data/error-reporting";
import { eraseLeftovers } from "./data/leftovers";
import { type Account, SessionManager } from "./data/session";
import { forget } from "./data/who";
import { router } from "./router";
import "./styles/fonts.css";
import "./styles/app.css";

const root = document.getElementById("root");
if (!root) throw new Error("#root missing from index.html");

// Errors are taken from the very start and sent once Sentry has loaded, after the first screen.
const reporter = new BufferedReporter();
let sending: Promise<void> | null = null;
const early = (e: ErrorEvent | PromiseRejectionEvent) =>
  reporter.capture("reason" in e ? e.reason : e.error, { event: "web.uncaught" });
window.addEventListener("error", early);
window.addEventListener("unhandledrejection", early);

/** Set by signing out here, read once by the sign-in page that follows. */
const LEFT_KEY = "prism.left";
const justLeft = sessionStorage.getItem(LEFT_KEY) !== null;
sessionStorage.removeItem(LEFT_KEY);

/** What drew the sign-in page, kept so the app can be drawn in the same place. */
let signInScreen: Root | null = null;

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
// The phone app's sign-in page. It always asks for a fresh sign-in, even when this browser is
// signed in, so a link from someone else can't quietly hand them the account; the server
// also refuses a web session older than five minutes.
if (location.pathname === "/app-sign-in") {
  await signInFirst(root, sessions);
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

const account = sessions.account() ?? (await signInFirst(root, sessions, justLeft));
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
const services = {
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
    // Said once, on the sign-in page this ends at.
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

// After the sign-in page, the app is drawn in its place in one step: no empty screen between.
(signInScreen ?? createRoot(root)).render(
  <StrictMode>
    <WorkspaceProvider workspace={app.workspace}>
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

/** Nobody is signed in on this browser: show sign-in until someone is. */
function signInFirst(
  el: HTMLElement,
  sessions: SessionManager,
  signedOut = false,
): Promise<Account> {
  return new Promise((resolve) => {
    const screen = createRoot(el);
    signInScreen = screen;
    screen.render(
      <StrictMode>
        <SignIn
          sessions={sessions}
          signedOut={signedOut}
          onSignedIn={(a) => {
            // The app's frame stays on screen while this device's data is opened.
            screen.render(
              <StrictMode>
                <Opening />
              </StrictMode>,
            );
            resolve(a);
          }}
          // Nobody can sign in, so nobody would reach the place where reporting starts.
          onGoogleMissing={(why) => {
            reporter.capture(new Error("Google's sign-in button didn't show"), {
              event: "web.sign_in.google_missing",
              code: why,
            });
            void sendErrors();
          }}
        />
      </StrictMode>,
    );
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
      signInScreen?.unmount();
      signInScreen = null;
      el.innerHTML = "";
      const p = document.createElement("p");
      p.className = "boot-error";
      p.textContent = "Prism couldn't start. Trying again.";
      el.append(p);
      await new Promise((r) => setTimeout(r, Math.min(30_000, 1_000 * 2 ** attempt)));
    }
  }
}
