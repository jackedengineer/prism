import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { AppProvider } from "./app-context";
import { Actions } from "./data/actions";
import { boot } from "./data/boot";
import { API_URL } from "./data/config";
import { WorkspaceProvider } from "./data/react";
import { StreamRegistry } from "./data/stream";
import { router } from "./router";
import "./styles/fonts.css";
import "./styles/app.css";

const root = document.getElementById("root");
if (!root) throw new Error("#root missing from index.html");

const app = await bootOrExplain(root);
const services = {
  actions: new Actions(app.workspace, app.session.deviceId),
  streams: new StreamRegistry({
    url: (runId) => `${API_URL}/v1/runs/${runId}/events`,
    getToken: () => app.sessions.getToken(),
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

/** The first visit needs the server to sign in; after that the app starts offline. */
async function bootOrExplain(el: HTMLElement): ReturnType<typeof boot> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await boot();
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
