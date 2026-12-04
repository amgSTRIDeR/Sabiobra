import Anthropic from '@anthropic-ai/sdk';
import type { ErrorCode, GenerateRequest, GenerateResult, LLMProvider } from '@sabiobra/contracts';
import { LlmError } from './ollama-provider';
import { REASONING_ALLOWANCE_TOKENS } from './reasoning-allowance';

/** The only Claude API origin; requested as an exact host permission (ADR 0002). */
export const ANTHROPIC_ORIGIN = 'https://api.anthropic.com';

// Same overall limit as local generation (PROJECT.md §8.1).
const GENERATE_TIMEOUT_MS = 300_000;

export interface AnthropicProviderOptions {
  apiKey: string;
  /** For tests; the extension uses the global fetch. */
  fetch?: (url: string | URL | Request, init?: RequestInit) => Promise<Response>;
}

/** Opt-in cloud generation through the Claude API (PROJECT.md §8.3). */
export class AnthropicProvider implements Pick<LLMProvider, 'id' | 'generate'> {
  readonly id = 'anthropic';
  private readonly client: Anthropic;

  constructor(options: AnthropicProviderOptions) {
    this.client = new Anthropic({
      apiKey: options.apiKey,
      baseURL: ANTHROPIC_ORIGIN,
      // The user's own key in their own extension page; it never reaches a web page or content script.
      dangerouslyAllowBrowser: true,
      // A failed call ends the task with a clear error; the user decides whether to run it again.
      maxRetries: 0,
      ...(options.fetch === undefined ? {} : { fetch: options.fetch }),
    });
  }

  async generate(request: GenerateRequest, signal?: AbortSignal): Promise<GenerateResult> {
    const system = request.messages
      .filter((message) => message.role === 'system')
      .map((message) => message.content)
      .join('\n\n');
    const messages = toAnthropicMessages(request.messages);
    const outputConfig = {
      ...(request.effort === undefined ? {} : { effort: request.effort }),
      ...(request.responseSchema === undefined
        ? {}
        : { format: { type: 'json_schema' as const, schema: request.responseSchema } }),
    };

    const timeout = new AbortController();
    const timer = setTimeout(() => timeout.abort(), GENERATE_TIMEOUT_MS);
    const combined = signal ? AbortSignal.any([signal, timeout.signal]) : timeout.signal;
    try {
      // No sampling parameters: API version 2026-10-21 rejects `temperature` on every model.
      const response = await this.client.messages.create(
        {
          model: request.model,
          max_tokens: request.maxOutputTokens + REASONING_ALLOWANCE_TOKENS,
          ...(system === '' ? {} : { system }),
          messages,
          ...(Object.keys(outputConfig).length === 0 ? {} : { output_config: outputConfig }),
        },
        { signal: combined },
      );
      if (response.stop_reason === 'refusal') {
        throw new LlmError('PROVIDER_REFUSED', 'The model declined the request', { provider: 'anthropic' });
      }
      const cutOff = response.stop_reason === 'max_tokens' || response.stop_reason === 'model_context_window_exceeded';
      const { input_tokens, output_tokens, cache_read_input_tokens, cache_creation_input_tokens } = response.usage;
      const cacheRead = cache_read_input_tokens ?? null;
      const cacheWrite = cache_creation_input_tokens ?? null;
      return {
        content: response.content.flatMap((block) => (block.type === 'text' ? [block.text] : [])).join(''),
        finishReason: cutOff ? 'length' : response.stop_reason,
        usage: {
          // `input_tokens` counts only the uncached part of the prompt.
          promptTokens: input_tokens + (cacheRead ?? 0) + (cacheWrite ?? 0),
          outputTokens: output_tokens,
          totalDurationMs: null,
          ...(cacheRead === null ? {} : { cacheReadTokens: cacheRead }),
          ...(cacheWrite === null ? {} : { cacheWriteTokens: cacheWrite }),
        },
      };
    } catch (error) {
      if (error instanceof LlmError) throw error;
      if (signal?.aborted) throw providerError('CANCELLED', 'The request was cancelled', error);
      if (timeout.signal.aborted) throw providerError('MODEL_TIMEOUT', 'The Claude API did not answer in time', error);
      if (error instanceof Anthropic.APIError && error.status !== undefined) {
        throw providerError(codeForStatus(error.status), `The Claude API responded with HTTP ${error.status}`, error);
      }
      if (error instanceof Anthropic.APIConnectionError) {
        throw providerError('RUNTIME_UNAVAILABLE', 'The Claude API is not reachable', error);
      }
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }
}

function codeForStatus(status: number): ErrorCode {
  if (status === 401 || status === 403) return 'PROVIDER_AUTH_FAILED';
  if (status === 404) return 'MODEL_NOT_FOUND';
  if (status === 429) return 'PROVIDER_RATE_LIMITED';
  return 'RUNTIME_UNAVAILABLE';
}

function providerError(code: ErrorCode, message: string, cause: unknown): LlmError {
  const httpStatus = cause instanceof Anthropic.APIError ? cause.status : undefined;
  return new LlmError(code, message, {
    cause,
    provider: 'anthropic',
    ...(httpStatus === undefined ? {} : { httpStatus }),
  });
}

// The API accepts at most four breakpoints per request; the prompts use up to three.
const MAX_CACHE_BREAKPOINTS = 4;

type TextBlock = { type: 'text'; text: string; cache_control?: { type: 'ephemeral' } };
type AnthropicMessage = { role: 'user' | 'assistant'; content: string | TextBlock[] };

/**
 * Non-system messages for the API. Messages split at cache breakpoints become text blocks of one
 * turn, each stable part marked for caching (ADR 0002, C2); other messages stay plain text.
 */
function toAnthropicMessages(messages: GenerateRequest['messages']): AnthropicMessage[] {
  const result: AnthropicMessage[] = [];
  let blocks: TextBlock[] | null = null;
  let breakpoints = 0;
  for (const message of messages) {
    if (message.role === 'system') continue;
    if (blocks === null && !message.cacheBreakpoint) {
      result.push({ role: message.role, content: message.content });
      continue;
    }
    blocks ??= [];
    const marked = message.cacheBreakpoint === true && breakpoints < MAX_CACHE_BREAKPOINTS;
    if (marked) breakpoints += 1;
    blocks.push(marked ? { type: 'text', text: message.content, cache_control: { type: 'ephemeral' } } : { type: 'text', text: message.content });
    if (!message.cacheBreakpoint) {
      result.push({ role: message.role, content: blocks });
      blocks = null;
    }
  }
  if (blocks !== null) throw new RangeError('A prompt ends with a message that continues');
  return result;
}
