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

export default defineConfig({
  plugins: [tokens(), react(), tailwindcss()],
  server: { port: 5173, strictPort: true },
  build: {
    target: "es2022",
    manifest: true,
    sourcemap: "hidden",
  },
  worker: { format: "es" },
  optimizeDeps: { exclude: ["@sqlite.org/sqlite-wasm"] },
});
