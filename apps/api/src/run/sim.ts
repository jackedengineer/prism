import type { Message, Usage } from "@prism/protocol";
import { type Provider, ProviderError, type ProviderEvent, type ProviderRequest } from "./provider";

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
    switch (req.modelId) {
      case "sim/fail-early":
        throw new ProviderError("The simulated provider is unavailable.", true);
      case "sim/cutoff": {
        // Cuts off a first attempt only, so continuing it can be tested end to end.
        if (carried) {
          yield* this.words(words, req.signal);
          yield { type: "usage", usage: price(inputTokens, estimateTokens(words.join(""))) };
          return;
        }
        yield* this.words(words.slice(0, Math.ceil(words.length / 2)), req.signal);
        throw new ProviderError("The simulated provider stopped midway.", true);
      }
      case "sim/stall": {
        yield* this.words(words.slice(0, 3), req.signal);
        await new Promise<never>((_, rejectStall) => {
          req.signal.addEventListener("abort", () => rejectStall(req.signal.reason), {
            once: true,
          });
        });
        return;
      }
      default: {
        yield* this.words(words, req.signal);
        yield { type: "usage", usage: price(inputTokens, estimateTokens(words.join(""))) };
      }
    }
  }

  estimateUsage(_modelId: string, messages: Message[], outputText: string): Usage {
    const input = estimateTokens(messages.map(textOf).join(" "));
    return { ...price(input, estimateTokens(outputText)), estimated: true };
  }

  private async *words(words: string[], signal: AbortSignal): AsyncIterable<ProviderEvent> {
    for (const w of words) {
      signal.throwIfAborted();
      if (this.delayMs > 0) await sleep(this.delayMs, signal);
      yield { type: "text", text: w };
    }
  }
}

function textOf(m: Message): string {
  return m.parts.map((p) => (p.type === "text" && "text" in p ? String(p.text) : "")).join("");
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
