import type { Message, Usage } from "@prism/protocol";

export type ProviderEvent = { type: "text"; text: string } | { type: "usage"; usage: Usage };

export interface ProviderRequest {
  modelId: string;
  messages: Message[];
  signal: AbortSignal;
}

/** One interface for every model source, so runs never depend on a provider's wire format. */
export interface Provider {
  stream(req: ProviderRequest): AsyncIterable<ProviderEvent>;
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
