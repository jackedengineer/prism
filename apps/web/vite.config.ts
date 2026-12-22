import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { toCss } from "@prism/tokens";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const TOKENS_CSS = fileURLToPath(new URL("./src/styles/tokens.css", import.meta.url));

/** Keeps src/styles/tokens.css in step with @prism/tokens. A test checks it is current. */
function tokens(): Plugin {
  return {
    name: "prism-tokens",
    buildStart() {
      const css = toCss();
      let current = "";
      try {
        current = readFileSync(TOKENS_CSS, "utf8");
      } catch {
        // First run.
      }
      if (current !== css) writeFileSync(TOKENS_CSS, css);
    },
  };
}

/**
 * `vite preview` sends the same headers as the deployed app (public/_headers), so browser
 * tests run under the real Content Security Policy. Only the `/*` block applies here.
 */
function deployedHeaders(): Plugin {
  const text = readFileSync(fileURLToPath(new URL("./public/_headers", import.meta.url)), "utf8");
  const headers: [string, string][] = [];
  let inAll = false;
  for (const line of text.split("\n")) {
    if (!line.trim() || line.startsWith("#")) continue;
    if (!/^\s/.test(line)) {
      inAll = line.trim() === "/*";
      continue;
    }
    if (!inAll) continue;
    const i = line.indexOf(":");
    const name = line.slice(0, i).trim();
    // HSTS on localhost would pin http://localhost to https in the test browser.
    if (name !== "Strict-Transport-Security") headers.push([name, line.slice(i + 1).trim()]);
  }
  return {
    name: "prism-deployed-headers",
    configurePreviewServer(server) {
      server.middlewares.use((_req, res, next) => {
        for (const [k, v] of headers) res.setHeader(k, v);
        next();
      });
    },
  };
}

/** Same origin as when deployed: API paths go to the local API Worker. */
const API = process.env.PRISM_API_ORIGIN ?? "http://localhost:8787";
const proxy = {
  "/v1": { target: API, ws: true },
  "/dev": { target: API },
  "/health": { target: API },
};

export default defineConfig({
  plugins: [tokens(), react(), tailwindcss(), deployedHeaders()],
  server: { port: 5173, strictPort: true, proxy },
  preview: { port: 5173, strictPort: true, proxy },
  build: {
    target: "es2022",
    manifest: true,
    rolldownOptions: {
      // The app, and the public pages the stores link to: plain HTML at /privacy and so on.
      input: ["index", "privacy", "terms", "support", "delete-account"].map((name) =>
        fileURLToPath(new URL(`./${name}.html`, import.meta.url)),
      ),
    },
    sourcemap: "hidden",
  },
  worker: { format: "es" },
  optimizeDeps: { exclude: ["@sqlite.org/sqlite-wasm"] },
});
