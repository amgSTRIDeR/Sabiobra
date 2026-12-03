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
}

export type JsonSchema = Record<string, unknown>;

export interface GenerateRequest {
  model: string;
  messages: Message[];
  responseSchema?: JsonSchema;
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
  usage: { promptTokens: number | null; outputTokens: number | null; totalDurationMs: number | null };
}

/** `stream` from PROJECT.md §7 is added together with streaming support. */
export interface LLMProvider {
  readonly id: string;
  health(signal?: AbortSignal): Promise<ProviderHealth>;
  listModels(signal?: AbortSignal): Promise<ModelInfo[]>;
  generate(request: GenerateRequest, signal?: AbortSignal): Promise<GenerateResult>;
}
