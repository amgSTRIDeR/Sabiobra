/** Provider-neutral inference contract (PROJECT.md §7); Skills depend on it, never on an adapter. */

export type ProviderHealth =
  | { status: 'available'; version: string }
  | { status: 'unavailable' }
  // The runtime is running but refuses requests from this extension's origin.
  | { status: 'origin-rejected' };

export interface ModelInfo {
  name: string;
  digest: string;
  sizeBytes: number;
  parameterSize: string | null;
  quantization: string | null;
}

export interface Message {
  role: 'system' | 'user' | 'assistant';
  content: string;
  /**
   * The prompt up to and including this message is a stable prefix, and its text continues directly
   * in the next message. Providers with explicit caching mark a cache breakpoint here; the others
   * join the two messages back into one text.
   */
  cacheBreakpoint?: boolean;
}

export type JsonSchema = Record<string, unknown>;

export interface GenerateRequest {
  model: string;
  messages: Message[];
  responseSchema?: JsonSchema;
  /** Limit for the answer itself; cloud providers add room for reasoning on top. */
  maxOutputTokens: number;
  temperature: number;
  contextLimit: number;
  /** Reasoning depth for cloud providers that support it (ADR 0002); Ollama runs without thinking. */
  effort?: 'low' | 'medium' | 'high';
}

export interface GenerateResult {
  content: string;
  /** `length` means the output limit cut the answer off, so structured output is incomplete. */
  finishReason: string | null;
  usage: {
    /** All input tokens, cached ones included. */
    promptTokens: number | null;
    outputTokens: number | null;
    totalDurationMs: number | null;
    /** Input tokens read from or written to a provider's prompt cache, where it reports them. */
    cacheReadTokens?: number | null;
    cacheWriteTokens?: number | null;
  };
}

/** `stream` from PROJECT.md §7 is added together with streaming support. */
export interface LLMProvider {
  readonly id: string;
  health(signal?: AbortSignal): Promise<ProviderHealth>;
  listModels(signal?: AbortSignal): Promise<ModelInfo[]>;
  generate(request: GenerateRequest, signal?: AbortSignal): Promise<GenerateResult>;
}

/** Joins messages split at cache breakpoints, for providers and readers that need one text. */
export function joinContinued(messages: Message[]): Message[] {
  const joined: Message[] = [];
  let pending: Message | null = null;
  for (const message of messages) {
    const merged: Message = pending ? { role: pending.role, content: pending.content + message.content } : { role: message.role, content: message.content };
    if (message.cacheBreakpoint) pending = merged;
    else {
      joined.push(merged);
      pending = null;
    }
  }
  if (pending) joined.push(pending);
  return joined;
}
