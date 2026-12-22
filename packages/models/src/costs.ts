/** US dollars per million tokens, which is the same number as micro-dollars per token. */
interface Rates {
  input: number;
  cacheWrite: number;
  cacheRead: number;
  output: number;
}
interface Price extends Rates {
  /** Dearer rates for the whole request when its prompt, cached part included, is longer. */
  over?: { promptTokens: number; rates: Rates };
}

const OPUS: Price = { input: 4, cacheWrite: 5, cacheRead: 0.2, output: 20 };
const OLDER_OPUS: Price = { input: 5, cacheWrite: 6.25, cacheRead: 0.5, output: 25 };
const SONNET: Price = { input: 2, cacheWrite: 2.5, cacheRead: 0.1, output: 10 };

/**
 * Anthropic's prices with 5-minute caching, checked on 22 December 2026 against
 * https://platform.claude.com/docs/en/about-claude/pricing. The older models are here because
 * Anthropic may answer with one of them when the model asked for declines.
 */
const PRICES: Readonly<Record<string, Price>> = {
  "claude-opus-5-6": OPUS,
  "claude-sonnet-5-6": SONNET,
  "claude-haiku-5-5": {
    input: 0.1,
    cacheWrite: 0.125,
    cacheRead: 0.01,
    output: 0.5,
    over: {
      promptTokens: 100_000,
      rates: { input: 0.5, cacheWrite: 0.625, cacheRead: 0.05, output: 2.5 },
    },
  },
  "claude-opus-5-5": OPUS,
  "claude-opus-5": OLDER_OPUS,
  "claude-opus-4-8": OLDER_OPUS,
  "claude-sonnet-5-5": SONNET,
  "claude-sonnet-5": { ...SONNET, cacheRead: 0.2 },
};

/** Simulated models: one micro-dollar a token in, four out. */
const SIMULATED: Price = { input: 1, cacheWrite: 1, cacheRead: 1, output: 4 };
const SIMULATED_IDS = new Set(["echo", "fail-early", "cutoff", "stall"]);

export interface Tokens {
  /** Input that was neither read from nor written to the cache. */
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

/**
 * What a request cost in whole micro-dollars, rounded up. Takes the company's own model id.
 * An unknown model is priced at the dearest rate we know: a wrong price must never be free.
 */
export function costMicros(apiModel: string, t: Tokens): number {
  const price = PRICES[apiModel] ?? (SIMULATED_IDS.has(apiModel) ? SIMULATED : OLDER_OPUS);
  const prompt = t.input + t.cacheRead + t.cacheWrite;
  const r = price.over && prompt > price.over.promptTokens ? price.over.rates : price;
  const exact =
    t.input * r.input +
    t.cacheRead * r.cacheRead +
    t.cacheWrite * r.cacheWrite +
    t.output * r.output;
  // Drops floating-point dust first, so 10,000.000000001 doesn't round up to 10,001.
  return Math.ceil(Number(exact.toFixed(6)));
}

/**
 * Tokens in a text, by its size in UTF-8: about right for English and code, and not far under
 * for scripts that take several bytes a letter. For limits and stopped answers only; finished
 * answers use the company's own count.
 */
export function estimateTokens(text: string): number {
  let bytes = 0;
  for (const ch of text) {
    const c = ch.codePointAt(0) ?? 0;
    bytes += c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4;
  }
  return Math.ceil(bytes / 3);
}

/**
 * Micro-dollars as people read them: "$0.02", or "under $0.01" for small amounts. A cost we
 * counted ourselves, because the answer was stopped or cut off, reads "about $0.02".
 */
export function formatCost(micros: number, opts: { estimated?: boolean | undefined } = {}): string {
  if (micros <= 0) return "$0.00";
  if (micros < 10_000) return "under $0.01";
  const amount = `$${(micros / 1_000_000).toFixed(2)}`;
  return opts.estimated ? `about ${amount}` : amount;
}
