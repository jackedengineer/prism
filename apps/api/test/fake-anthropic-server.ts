import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { Readable } from "node:stream";
import { pathToFileURL } from "node:url";
import { fakeAnthropic } from "./fake-anthropic.ts";

/** Serves the stand-in over HTTP. Listens on this machine only. */
export async function startFakeAnthropic(port = 0): Promise<{ url: string; server: Server }> {
  const server = createServer(async (req, res) => {
    // For whoever waits for this server to be up.
    if (req.method === "GET") return void res.end("ok");
    const gone = new AbortController();
    res.on("close", () => gone.abort());
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const reply = await fakeAnthropic(
      new Request(`http://localhost${req.url}`, {
        method: req.method ?? "POST",
        headers: Object.fromEntries(Object.entries(req.headers).map(([k, v]) => [k, String(v)])),
        body: Buffer.concat(chunks),
        signal: gone.signal,
      }),
    );
    res.writeHead(reply.status, Object.fromEntries(reply.headers));
    if (!reply.body) return void res.end();
    const body = Readable.fromWeb(reply.body as import("node:stream/web").ReadableStream);
    // The caller hanging up midway is normal: that is what Stop does.
    body.on("error", () => res.destroy());
    body.pipe(res);
  });
  await new Promise<void>((ready) => server.listen(port, "127.0.0.1", ready));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, server };
}

// Run directly by the browser tests: node test/fake-anthropic-server.ts 8790
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const { url } = await startFakeAnthropic(Number(process.argv[2] ?? 8790));
  process.stdout.write(`Stand-in for Anthropic at ${url}\n`);
}
