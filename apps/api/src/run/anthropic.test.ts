import type { Message, Usage } from "@prism/protocol";
import { describe, expect, it } from "vitest";
import { fakeAnthropic } from "../../test/fake-anthropic";
import { AnthropicProvider } from "./anthropic";
import { ProviderError } from "./provider";

const OPUS = "anthropic/claude-opus-5-6";
const NOW = new Date("2026-12-22T10:00:00Z");

function message(role: "user" | "assistant", text: string): Message {
  return {
    id: crypto.randomUUID(),
    threadId: "t",
    parentId: null,
    role,
    parts: text ? [{ type: "text", text }] : [],
  } as Message;
}

/** Runs one answer against the stand-in and collects what the runner would see. */
async function run(
  messages: Message[] | string,
  opts: { modelId?: string; apiKey?: string; stopAfter?: number } = {},
) {
  const sent: { body: Record<string, unknown>; headers: Headers }[] = [];
  const provider = new AnthropicProvider({
    apiKey: opts.apiKey ?? "test-key",
    baseURL: "https://anthropic.test",
    now: () => NOW,
    fetch: async (input, init) => {
      const req = new Request(input as string, init as RequestInit);
      sent.push({ body: await req.clone().json(), headers: req.headers });
      return fakeAnthropic(req);
    },
  });
  const controller = new AbortController();
  let text = "";
  let usage: Usage | undefined;
  let error: unknown;
  let events = 0;
  try {
    for await (const ev of provider.stream({
      modelId: opts.modelId ?? OPUS,
      messages: typeof messages === "string" ? [message("user", messages)] : messages,
      signal: controller.signal,
    })) {
      if (ev.type === "text") text += ev.text;
      else usage = ev.usage;
      if (++events === opts.stopAfter) controller.abort(new Error("stop"));
    }
  } catch (err) {
    error = err;
  }
  return { text, usage, error, body: sent[0]?.body ?? {}, headers: sent[0]?.headers, sent };
}

const kindOf = (e: unknown) => (e instanceof ProviderError ? e.kind : e);

describe("Anthropic", () => {
  it("streams the answer and reports what it really cost", async () => {
    const r = await run("What is a prism?");
    expect(r.error).toBeUndefined();
    expect(r.text).toBe("Claude read 1 messages. You asked: What is a prism?");
    // 100 tokens at $4 and 60 at $20 per million.
    expect(r.usage).toEqual({ inputTokens: 100, outputTokens: 60, costMicros: 1_600 });
  });

  it("asks for thinking, caching and a fallback, and never sends a sampling setting", async () => {
    const { body, headers } = await run("Hi");
    expect(body).toMatchObject({
      model: "claude-opus-5-6",
      stream: true,
      max_tokens: 16_000,
      thinking: { type: "adaptive" },
      output_config: { effort: "medium" },
      cache_control: { type: "ephemeral" },
      fallbacks: "default",
    });
    expect(body).not.toHaveProperty("temperature");
    expect(headers?.get("anthropic-beta")).toContain("server-side-fallback");
    expect(JSON.stringify(body.system)).toContain("22 December 2026");
    expect(JSON.stringify(body.system)).toContain("Never write sexually explicit content");
  });

  it("leaves the fallback out for Haiku, which doesn't take one", async () => {
    const r = await run("Hi", { modelId: "anthropic/claude-haiku-5-5" });
    expect(r.error).toBeUndefined();
    expect(r.body).not.toHaveProperty("fallbacks");
  });

  it("sends the thread in order and leaves out messages with no text", async () => {
    const r = await run([
      message("user", "First"),
      message("assistant", ""),
      message("user", "   "),
      message("user", "Second"),
    ]);
    expect(r.error).toBeUndefined();
    expect(r.body.messages).toEqual([
      { role: "user", content: "First" },
      { role: "user", content: "Second" },
    ]);
  });

  it("continues a cut-off answer with an instruction, since these models refuse a prefill", async () => {
    const r = await run([
      message("user", "Tell me a story"),
      message("assistant", "The first half, "),
    ]);
    expect(r.error).toBeUndefined();
    expect(r.text).toBe("and the second half.");
    const sent = r.body.messages as { role: string; content: string }[];
    expect(sent).toHaveLength(3);
    expect(sent[1]).toEqual({ role: "assistant", content: "The first half, " });
    expect(sent[2]?.role).toBe("user");
  });

  it("says a too-long answer was cut off, with its text and cost kept", async () => {
    const r = await run("[cutoff]");
    expect(kindOf(r.error)).toBe("cut_off");
    expect(r.text).toBe("The first half, ");
    expect(r.usage?.costMicros).toBe(1_600);
    expect(r.usage?.estimated).toBeUndefined();
  });

  it("tells a refusal from a failure, before any text and midway", async () => {
    expect(kindOf((await run("[refuse]")).error)).toBe("refused");
    const midway = await run("[refuse-midway]");
    expect(kindOf(midway.error)).toBe("refused");
    expect(midway.usage?.costMicros).toBe(1_600);
  });

  it("charges for a refusal before any text only in the categories Anthropic bills", async () => {
    expect((await run("[refuse]")).usage?.costMicros).toBe(0);
    expect((await run("[refuse-billed]")).usage?.costMicros).toBe(400);
  });

  it("names the model that answered when it wasn't the one asked for, and bills each attempt", async () => {
    const whole = await run("[fallback]");
    expect(whole.error).toBeUndefined();
    expect(whole.usage?.servedBy).toBe("claude-opus-5-5");
    expect(whole.usage?.costMicros).toBe(1_600);
    const midway = await run("[fallback-midway]");
    expect(midway.text).toBe("The first part, then the rest.");
    expect(midway.usage?.servedBy).toBe("claude-opus-5-5");
    expect(midway.usage?.costMicros).toBe(3_200);
  });

  it("knows the cost so far when stopped during silent thinking", async () => {
    // Usage arrives with message_start, the start of thinking, and its first 50 tokens.
    const r = await run("[think-forever]", { stopAfter: 3 });
    expect(r.text).toBe("");
    expect(r.usage).toMatchObject({ inputTokens: 100, estimated: true });
    expect(r.usage?.outputTokens).toBeGreaterThanOrEqual(50);
    expect(r.error).not.toBeInstanceOf(ProviderError);
    expect(r.error).toBeDefined();
  });

  it("treats a stream that ends without saying why as cut off", async () => {
    const r = await run("[connection-lost]");
    expect(kindOf(r.error)).toBe("cut_off");
    expect(r.usage?.estimated).toBe(true);
  });

  it.each([
    ["[overloaded]", "overloaded"],
    ["[error-midway]", "overloaded"],
    ["[rate-limited]", "rate_limited"],
    ["[no-credit]", "not_set_up"],
  ])("maps %s to %s", async (text, kind) => {
    expect(kindOf((await run(text)).error)).toBe(kind);
  });

  it("says it isn't set up when there is no key, without calling anyone", async () => {
    const r = await run("Hi", { apiKey: "" });
    expect(kindOf(r.error)).toBe("not_set_up");
    expect(r.sent).toHaveLength(0);
  });

  it("never lets the provider's words, which quote the prompt, into an error", async () => {
    for (const text of ["[overloaded] my secret plan", "[error-midway] my secret plan"]) {
      const { error } = await run(text);
      expect(error).toBeInstanceOf(ProviderError);
      const e = error as Error;
      expect(`${e.message} ${e.stack} ${JSON.stringify(e)} ${String(e.cause)}`).not.toContain(
        "secret",
      );
    }
  });
});
