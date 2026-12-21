import { type ChildProcess, spawn } from "node:child_process";
import { resolve } from "node:path";

const PORT = Number(process.env.PRISM_E2E_PORT ?? 8799);
let server: ChildProcess | null = null;

/** Starts the real Workers under `wrangler dev` (workerd, local storage) for end-to-end tests. */
export async function setup(): Promise<void> {
  const cwd = resolve(import.meta.dirname, "../../../apps/api");
  server = spawn(
    "pnpm",
    [
      "exec",
      "wrangler",
      "dev",
      // The API and the runner Worker, as they run when deployed.
      "-c",
      "wrangler.jsonc",
      "-c",
      "../runner/wrangler.jsonc",
      "--port",
      String(PORT),
      "--var",
      "SIM_TOKEN_DELAY_MS:5",
      "--persist-to",
      resolve(import.meta.dirname, ".state"),
    ],
    { cwd, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, CI: "1" } },
  );
  let output = "";
  server.stdout?.on("data", (d) => (output += String(d)));
  server.stderr?.on("data", (d) => (output += String(d)));
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/health`);
      if (res.ok) {
        process.env.PRISM_E2E_URL = `http://127.0.0.1:${PORT}`;
        return;
      }
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  server.kill();
  throw new Error(`wrangler dev did not start:\n${output.slice(-3000)}`);
}

export async function teardown(): Promise<void> {
  server?.kill("SIGTERM");
}
