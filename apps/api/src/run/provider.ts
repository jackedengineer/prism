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

export class ProviderError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = "ProviderError";
  }
}
