import Anthropic from "@anthropic-ai/sdk";
import { apiModelId, costMicros, estimateTokens, MAX_OUTPUT_TOKENS } from "@prism/models";
import type { Message, Usage } from "@prism/protocol";
import {
  type Provider,
  ProviderError,
  type ProviderErrorKind,
  type ProviderEvent,
  type ProviderRequest,
  textOf,
} from "./provider";

type StreamParams = Anthropic.Beta.Messages.MessageCreateParamsStreaming;
type Counts = {
  input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
  output_tokens: number;
};

const FALLBACK_BETA = "server-side-fallback-2026-07-01";
const THINKING_COUNT_BETA = "thinking-token-count-2026-05-13";
/** Haiku has no fallback models: asking for one is an error. */
const WITHOUT_FALLBACK = new Set(["claude-haiku-5-5"]);

/**
 * Refusals Anthropic doesn't charge for, when nothing had been written yet. Its usage report
 * counts their tokens all the same, and doesn't say which are free. Checked on 22 December 2026:
 * https://platform.claude.com/docs/en/build-with-claude/refusals-and-fallback/pricing
 */
const FREE_REFUSALS: ReadonlySet<string | null> = new Set([
  "cyber",
  "cryptanalysis",
  "general_harms",
  null,
]);

const CONTINUE =
  "Your last answer was cut off. Carry on from the exact character where it ends. Don't repeat anything, and don't mention the break.";

export interface AnthropicOptions {
  apiKey: string | undefined;
  /** Another server that speaks the same protocol, for tests. */
  baseURL?: string | undefined;
  fetch?: typeof fetch;
  now?: () => Date;
}

/** Claude models, straight from Anthropic (architecture §10). */
export class AnthropicProvider implements Provider {
  constructor(private readonly opts: AnthropicOptions) {}

  async *stream(req: ProviderRequest): AsyncIterable<ProviderEvent> {
    const { apiKey, baseURL, fetch: customFetch } = this.opts;
    if (!apiKey) throw new ProviderError("not_set_up", { code: "no_key" });
    const client = new Anthropic({
      apiKey,
      // The SDK can log what it receives. Answers and prompts never go to logs.
      logLevel: "off",
      ...(baseURL ? { baseURL } : {}),
      ...(customFetch ? { fetch: customFetch } : {}),
    });
    const asked = apiModelId(req.modelId);
    const bill = new Bill(asked);
    let stop: string | null = null;
    try {
      const stream = await client.beta.messages.create(this.params(asked, req.messages), {
        signal: req.signal,
      });
      for await (const ev of stream) {
        switch (ev.type) {
          case "message_start":
            bill.start(ev.message.model, ev.message.usage);
            break;
          case "content_block_start":
            // Another model takes over midway; what was written so far stays.
            if (ev.content_block.type === "fallback")
              bill.handOver(ev.content_block.to.model, ev.content_block.trigger.category);
            break;
          case "content_block_delta":
            if (ev.delta.type === "text_delta") {
              bill.wrote(ev.delta.text);
              yield { type: "text", text: ev.delta.text };
            } else if (ev.delta.type === "thinking_delta") {
              bill.thought(ev.delta.estimated_tokens ?? 0);
            }
            break;
          case "message_delta":
            stop = ev.delta.stop_reason ?? stop;
            if (stop === "refusal") bill.declined(ev.delta.stop_details?.category ?? null);
            bill.close(ev.usage, ev.usage.iterations);
            break;
        }
        // Sent with every event, so silent thinking still counts as progress and as cost.
        const usage = bill.usage();
        if (usage) yield { type: "usage", usage };
      }
    } catch (err) {
      // The caller stopped it: not the provider's failure.
      req.signal.throwIfAborted();
      throw providerError(err);
    }
    // The SDK ends an aborted stream quietly.
    req.signal.throwIfAborted();
    if (stop === "end_turn" || stop === "stop_sequence") return;
    if (stop === "refusal") throw new ProviderError("refused");
    // Out of room, or the connection ended without a word on why.
    throw new ProviderError("cut_off", { code: stop ?? "no_stop_reason" });
  }

  private params(model: string, messages: Message[]): StreamParams {
    const fallback = !WITHOUT_FALLBACK.has(model);
    return {
      model,
      stream: true,
      max_tokens: MAX_OUTPUT_TOKENS,
      system: this.system(),
      messages: toMessages(messages),
      thinking: { type: "adaptive" },
      output_config: { effort: "medium" },
      // Caches the thread so far, so the next question in it is cheaper and starts sooner.
      cache_control: { type: "ephemeral" },
      betas: fallback ? [THINKING_COUNT_BETA, FALLBACK_BETA] : [THINKING_COUNT_BETA],
      ...(fallback ? { fallbacks: "default" as const } : {}),
    };
  }

  /** Changes once a day at most, so the cached thread stays valid. */
  private system(): string {
    const today = (this.opts.now?.() ?? new Date()).toLocaleDateString("en-GB", {
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    });
    return [
      "You are answering in Prism, a chat app for phones and the web.",
      `Today is ${today} (UTC).`,
      "Write in Markdown. Maths is shown as plain text, so write it in words and Unicode symbols, not LaTeX.",
      "You can't browse the web, open links or run code here. If an answer needs that, say so.",
      // What Google Play doesn't allow an AI app to produce (docs/adr/0004-safety-at-launch.md).
      "Never write sexually explicit content, anything sexual about minors, hatred of a group of people, or practical help with hurting people or breaking the law. That includes stories, role play and hypotheticals. Factual answers about health, history, law and safety are welcome.",
    ].join("\n");
  }
}

function toMessages(messages: Message[]): Anthropic.Beta.Messages.BetaMessageParam[] {
  const out = messages
    .map((m) => ({ role: m.role === "assistant" ? "assistant" : "user", content: textOf(m) }))
    // The API refuses a message with no words, such as an answer stopped before it began.
    .filter((m) => m.content.trim() !== "") as Anthropic.Beta.Messages.BetaMessageParam[];
  if (out.at(-1)?.role === "assistant") out.push({ role: "user", content: CONTINUE });
  return out;
}

/** Adds up what an answer costs: estimated while it is being written, exact once it ends. */
class Bill {
  private attempts: { model: string; prompt: Counts; output: number }[] = [];
  /** Why each model that declined did so, in order. */
  private readonly refusals: (string | null)[] = [];
  private final: Usage | null = null;

  constructor(private readonly asked: string) {}

  start(model: string, usage: Counts): void {
    this.attempts = [{ model, prompt: usage, output: usage.output_tokens }];
  }

  wrote(text: string): void {
    const a = this.attempts.at(-1);
    if (a) a.output += estimateTokens(text);
  }

  thought(tokens: number): void {
    const a = this.attempts.at(-1);
    if (a) a.output += tokens;
  }

  declined(category: string | null): void {
    this.refusals.push(category);
  }

  handOver(model: string, category: string | null): void {
    this.declined(category);
    const a = this.attempts.at(-1);
    // Before any output, message_start has already named the model that took over.
    if (!a || a.model === model) return;
    this.attempts.push({ model, prompt: a.prompt, output: 0 });
  }

  close(usage: Counts, iterations: Iterations): void {
    const last = this.attempts.at(-1);
    const model = last?.model ?? this.asked;
    // One entry for each model that ran, each at its own price. The plain totals cover only
    // the last one.
    const ran = (iterations ?? []).flatMap((i) =>
      i.type === "message" || i.type === "fallback_message"
        ? [{ model: i.model ?? model, counts: i as Counts }]
        : [],
    );
    if (ran.length === 0)
      ran.push({ model, counts: { ...last?.prompt, ...withoutNulls(usage) } as Counts });
    this.final = this.total(
      ran.map((a, i) => (this.wasFree(i, a.counts) ? { ...a, counts: { output_tokens: 0 } } : a)),
    );
  }

  private wasFree(attempt: number, counts: Counts): boolean {
    if (counts.output_tokens > 0 || attempt >= this.refusals.length) return false;
    return FREE_REFUSALS.has(this.refusals[attempt] ?? null);
  }

  usage(): Usage | null {
    if (this.final) return this.final;
    if (this.attempts.length === 0) return null;
    const soFar = this.attempts.map((a) => ({
      model: a.model,
      counts: { ...a.prompt, output_tokens: a.output },
    }));
    return { ...this.total(soFar), estimated: true };
  }

  private total(attempts: { model: string; counts: Counts }[]): Usage {
    let inputTokens = 0;
    let outputTokens = 0;
    let micros = 0;
    for (const { model, counts } of attempts) {
      const t = {
        input: counts.input_tokens ?? 0,
        cacheRead: counts.cache_read_input_tokens ?? 0,
        cacheWrite: counts.cache_creation_input_tokens ?? 0,
        output: counts.output_tokens,
      };
      inputTokens += t.input + t.cacheRead + t.cacheWrite;
      outputTokens += t.output;
      micros += costMicros(model, t);
    }
    const served = attempts.at(-1)?.model ?? this.asked;
    return {
      inputTokens,
      outputTokens,
      costMicros: micros,
      ...(served === this.asked ? {} : { servedBy: served }),
    };
  }
}

type Iterations = Anthropic.Beta.Messages.BetaUsage["iterations"];

function withoutNulls(usage: Counts): Partial<Counts> {
  return Object.fromEntries(Object.entries(usage).filter(([, v]) => v !== null));
}

const BY_TYPE: Readonly<Record<string, ProviderErrorKind>> = {
  invalid_request_error: "bad_request",
  not_found_error: "bad_request",
  authentication_error: "not_set_up",
  permission_error: "not_set_up",
  billing_error: "not_set_up",
  rate_limit_error: "rate_limited",
  overloaded_error: "overloaded",
  timeout_error: "timed_out",
  api_error: "unavailable",
};
const BY_STATUS: Readonly<Record<number, ProviderErrorKind>> = {
  400: "bad_request",
  401: "not_set_up",
  402: "not_set_up",
  403: "not_set_up",
  404: "bad_request",
  413: "bad_request",
  429: "rate_limited",
  504: "timed_out",
  529: "overloaded",
};

/** Keeps the kind, status and short code. The message and body can quote the prompt. */
function providerError(err: unknown): ProviderError {
  if (err instanceof ProviderError) return err;
  if (err instanceof Anthropic.APIConnectionTimeoutError) return new ProviderError("timed_out");
  if (err instanceof Anthropic.APIConnectionError) return new ProviderError("unavailable");
  if (err instanceof Anthropic.APIError) {
    const status = err.status as number | undefined;
    const kind =
      (err.type && BY_TYPE[err.type]) ??
      (status ? (BY_STATUS[status] ?? (status >= 500 ? "unavailable" : undefined)) : undefined) ??
      "unknown";
    return new ProviderError(kind || "unknown", {
      ...(status ? { status } : {}),
      ...(err.type ? { code: err.type } : {}),
    });
  }
  return new ProviderError("unknown");
}
