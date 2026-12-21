import type { Message, Usage } from "@prism/protocol";

export type ProviderEvent = { type: "text"; text: string } | { type: "usage"; usage: Usage };

export interface ProviderRequest {
  modelId: string;
  /**
   * Oldest first. When the last message is the model's own unfinished answer, the provider
   * carries on from its last word and streams only the new text (assistant prefill where the
   * provider supports it, an instruction to continue where it doesn't).
   */
  messages: Message[];
  signal: AbortSignal;
}

/** One interface for every model source, so runs never depend on a provider's wire format. */
export interface Provider {
  stream(req: ProviderRequest): AsyncIterable<ProviderEvent>;
  /**
   * What an answer cost when the provider couldn't say: it was stopped or cut off after some
   * words arrived. Uses the model's own prices; marked `estimated`.
   */
  estimateUsage(modelId: string, messages: Message[], outputText: string): Usage;
}

/** What went wrong at the provider, in our words. */
export type ProviderErrorKind =
  | "unavailable"
  | "overloaded"
  | "rate_limited"
  | "timed_out"
  | "cut_off"
  | "bad_request"
  | "refused"
  | "unknown";

const RETRYABLE: ReadonlySet<ProviderErrorKind> = new Set([
  "unavailable",
  "overloaded",
  "rate_limited",
  "timed_out",
  "cut_off",
]);
const SAFE_CODE = /^[A-Za-z0-9_.:-]{1,64}$/;

/**
 * A failed provider call. A provider's own error text can quote the prompt, and this error is
 * logged and sent to Sentry, so it holds only a kind we name, the HTTP status, and the
 * provider's short error code when it looks like one. Never pass the provider's message, body
 * or original error (as `cause`).
 */
export class ProviderError extends Error {
  readonly retryable: boolean;
  readonly status: number | undefined;
  readonly code: string | undefined;

  constructor(
    readonly kind: ProviderErrorKind,
    opts: { status?: number; code?: string } = {},
  ) {
    super(`Provider call failed: ${kind}`);
    this.name = "ProviderError";
    this.retryable = RETRYABLE.has(kind);
    const { status, code } = opts;
    this.status =
      status !== undefined && Number.isInteger(status) && status >= 100 && status <= 599
        ? status
        : undefined;
    this.code = code !== undefined && SAFE_CODE.test(code) ? code : undefined;
  }
}
