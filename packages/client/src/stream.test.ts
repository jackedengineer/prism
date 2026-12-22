// @vitest-environment node
import type { RunEvent } from "@prism/protocol";
import { describe, expect, it } from "vitest";
import { RunStream, type StreamState } from "./stream";

const frame = (e: RunEvent) => `id: ${e.offset}\nevent: run\ndata: ${JSON.stringify(e)}\n\n`;

/** A fake server: each connection serves events from the requested offset, then either ends or drops. */
function server(events: RunEvent[], dropAfter: number[]) {
  const requests: (string | null)[] = [];
  const fetchImpl = (async (_url: string, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    const last = headers.get("Last-Event-ID");
    requests.push(last);
    const from = last === null ? 0 : Number(last) + 1;
    const cut = dropAfter[requests.length - 1];
    const slice = events.filter((e) => e.offset >= from && (cut === undefined || e.offset < cut));
    // One frame split across chunks, as networks do; a drop happens after the data is read.
    const enc = new TextEncoder().encode(`: heartbeat\n\n${slice.map(frame).join("")}`);
    const chunks = [enc.slice(0, 7), enc.slice(7)];
    const body = new ReadableStream<Uint8Array>({
      pull(c) {
        const next = chunks.shift();
        if (next) c.enqueue(next);
        else if (cut === undefined) c.close();
        else c.error(new Error("connection dropped"));
      },
    });
    return new Response(body, { status: 200 });
  }) as typeof fetch;
  return { fetchImpl, requests };
}

const events: RunEvent[] = [
  { offset: 0, type: "status", status: "running" },
  { offset: 1, type: "text", text: "Hello" },
  { offset: 2, type: "text", text: ", world" },
  { offset: 3, type: "usage", usage: { inputTokens: 3, outputTokens: 2, costMicros: 20 } },
  { offset: 4, type: "done", status: "done" },
];

function follow(stream: RunStream): Promise<StreamState> {
  return new Promise((resolve) => {
    stream.subscribe((s) => {
      if (s.status === "done" || s.status === "blocked" || s.unreachable) resolve(s);
    });
  });
}

describe("answer stream", () => {
  it("assembles the answer text and finishes on done", async () => {
    const { fetchImpl } = server(events, []);
    const s = new RunStream("r1", {
      url: () => "x",
      getToken: async () => "t",
      fetchImpl,
      delay: () => 0,
    });
    const done = await follow(s);
    expect(done).toMatchObject({ text: "Hello, world", status: "done", nextOffset: 5 });
  });

  it("asks for a new token when the server refuses the old one, then carries on", async () => {
    const { fetchImpl: serve } = server(events, []);
    let calls = 0;
    let refused = 0;
    const fetchImpl = (async (url: string, init?: RequestInit) =>
      ++calls === 1 ? new Response("expired", { status: 401 }) : serve(url, init)) as typeof fetch;
    const s = new RunStream("r1", {
      url: () => "x",
      getToken: async () => "t",
      onTokenRefused: () => refused++,
      fetchImpl,
      delay: () => 0,
    });
    const done = await follow(s);
    expect(refused).toBe(1);
    expect(done).toMatchObject({ text: "Hello, world", status: "done" });
  });

  it("takes back what was shown when the answer turns out to be declined", async () => {
    const { fetchImpl } = server(
      [
        { offset: 0, type: "text", text: "Some of" },
        { offset: 1, type: "done", status: "blocked" },
      ],
      [],
    );
    const s = new RunStream("r1", {
      url: () => "x",
      getToken: async () => "t",
      fetchImpl,
      delay: () => 0,
    });
    expect(await follow(s)).toMatchObject({ text: "", status: "blocked" });
  });

  it("resumes after a dropped connection from the last event it saw, without repeating text", async () => {
    const { fetchImpl, requests } = server(events, [2, 3]);
    const s = new RunStream("r1", {
      url: () => "x",
      getToken: async () => "t",
      fetchImpl,
      delay: () => 0,
    });
    const done = await follow(s);
    expect(done.text).toBe("Hello, world");
    expect(requests).toEqual([null, "1", "2"]);
  });

  it("gives up quietly when the stream is gone; the saved answer arrives through sync", async () => {
    const fetchImpl = (async () => new Response("{}", { status: 404 })) as typeof fetch;
    const s = new RunStream("r1", {
      url: () => "x",
      getToken: async () => "t",
      fetchImpl,
      delay: () => 0,
    });
    expect((await follow(s)).unreachable).toBe(true);
  });

  it("stops retrying after repeated failures with no progress", async () => {
    let calls = 0;
    const fetchImpl = (async () => {
      calls++;
      throw new TypeError("offline");
    }) as typeof fetch;
    const s = new RunStream("r1", {
      url: () => "x",
      getToken: async () => "t",
      fetchImpl,
      delay: () => 0,
    });
    expect((await follow(s)).unreachable).toBe(true);
    expect(calls).toBe(8);
  });
});
