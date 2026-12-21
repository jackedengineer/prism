import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { onCLS, onINP, onLCP } from "web-vitals";
import { AppProvider } from "./app-context";
import { Actions } from "./data/actions";
import { boot } from "./data/boot";
import { API_URL } from "./data/config";
import { BufferedReporter, startSentry } from "./data/error-reporting";
import { WorkspaceProvider } from "./data/react";
import { StreamRegistry } from "./data/stream";
import { Telemetry } from "./data/telemetry";
import { Timings } from "./data/timings";
import { router } from "./router";
import "./styles/fonts.css";
import "./styles/app.css";

const root = document.getElementById("root");
if (!root) throw new Error("#root missing from index.html");

// Errors are taken from the very start and sent once Sentry has loaded, after the first screen.
const reporter = new BufferedReporter();
const early = (e: ErrorEvent | PromiseRejectionEvent) =>
  reporter.capture("reason" in e ? e.reason : e.error, { event: "web.uncaught" });
window.addEventListener("error", early);
window.addEventListener("unhandledrejection", early);

const app = await bootOrExplain(root);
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
const services = {
  actions: new Actions(app.workspace, app.session.deviceId, Date.now, timings),
  timings,
  streams: new StreamRegistry({
    url: (runId) => `${API_URL}/v1/runs/${runId}/events`,
    getToken: () => app.sessions.getToken(),
    onTokenRefused: () => app.sessions.invalidate(),
  }),
  deviceId: app.session.deviceId,
  log: app.log,
};

createRoot(root).render(
  <StrictMode>
    <WorkspaceProvider workspace={app.workspace}>
      <AppProvider services={services}>
        <RouterProvider router={router} />
      </AppProvider>
    </WorkspaceProvider>
  </StrictMode>,
);

// Started: the first screen has been drawn with this device's data.
requestAnimationFrame(() => telemetry.record("app_start_ms", performance.now()));

const dsn = import.meta.env.VITE_SENTRY_DSN;
if (dsn) {
  void startSentry(
    { dsn, environment: import.meta.env.MODE, release: import.meta.env.VITE_RELEASE },
    reporter,
  ).then(() => {
    // Sentry catches uncaught errors itself from here on.
    window.removeEventListener("error", early);
    window.removeEventListener("unhandledrejection", early);
  });
}

/** The first visit needs the server to sign in; after that the app starts offline. */
async function bootOrExplain(el: HTMLElement): ReturnType<typeof boot> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await boot(reporter);
    } catch {
      el.innerHTML = "";
      const p = document.createElement("p");
      p.className = "boot-error";
      p.textContent = "Can't reach Prism to sign in. Trying again.";
      el.append(p);
      await new Promise((r) => setTimeout(r, Math.min(30_000, 1_000 * 2 ** attempt)));
    }
  }
}
