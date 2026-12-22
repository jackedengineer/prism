import type { Message, Usage } from "@prism/protocol";
import {
  type Provider,
  ProviderError,
  type ProviderEvent,
  type ProviderRequest,
  textOf,
} from "./provider";

/**
 * A stand-in for real models. Deterministic, free, and able to fail in each way the
 * architecture plans for (§9, §19), so every path is tested without provider keys.
 */
export class SimProvider implements Provider {
  constructor(private readonly delayMs: number) {}

  async *stream(req: ProviderRequest): AsyncIterable<ProviderEvent> {
    const question = lastUserText(req.messages);
    const last = req.messages.at(-1);
    const carried = last?.role === "assistant" ? textOf(last) : "";
    const turns = req.messages.length - (carried ? 1 : 0);
    const full = reply(question, turns);
    // Continuing: carry on after the words already written (the whole reply, if they differ).
    const rest = carried && full.startsWith(carried) ? full.slice(carried.length) : full;
    const words = rest.split(/(?<= )/).filter((w) => w !== "");
    const inputTokens = estimateTokens(req.messages.map(textOf).join(" "));
    const write = (some: string[]) => this.words(some, inputTokens, req.signal);
    const exact = (): ProviderEvent => ({
      type: "usage",
      usage: price(inputTokens, estimateTokens(words.join(""))),
    });
    switch (req.modelId) {
      case "sim/fail-early":
        throw new ProviderError("unavailable", { status: 503 });
      case "sim/cutoff": {
        // Cuts off a first attempt only, so continuing it can be tested end to end.
        if (carried) {
          yield* write(words);
          yield exact();
          return;
        }
        yield* write(words.slice(0, Math.ceil(words.length / 2)));
        throw new ProviderError("cut_off");
      }
      case "sim/stall": {
        yield* write(words.slice(0, 3));
        await new Promise<never>((_, rejectStall) => {
          req.signal.addEventListener("abort", () => rejectStall(req.signal.reason), {
            once: true,
          });
        });
        return;
      }
      default: {
        yield* write(words);
        yield exact();
      }
    }
  }

  private async *words(
    words: string[],
    inputTokens: number,
    signal: AbortSignal,
  ): AsyncIterable<ProviderEvent> {
    let written = "";
    for (const w of words) {
      signal.throwIfAborted();
      if (this.delayMs > 0) await sleep(this.delayMs, signal);
      yield { type: "text", text: w };
      written += w;
      const usage = { ...price(inputTokens, estimateTokens(written)), estimated: true };
      yield { type: "usage", usage };
    }
  }
}

function lastUserText(messages: Message[]): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m?.role === "user") return textOf(m);
  }
  return "";
}

function reply(question: string, turns: number): string {
  const q = question.trim().slice(0, 200);
  return `This is a simulated answer to "${q}". It arrives a few words at a time, the way a real model streams, so the app can be built and tested without paying for one. This conversation has ${turns} message${turns === 1 ? "" : "s"} so far.`;
}

/** Simulated prices: one micro-dollar per input token, four per output token. */
function price(inputTokens: number, outputTokens: number): Usage {
  return { inputTokens, outputTokens, costMicros: inputTokens + outputTokens * 4 };
}

function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, rejectSleep) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(t);
        rejectSleep(signal.reason);
      },
      { once: true },
    );
  });
}
