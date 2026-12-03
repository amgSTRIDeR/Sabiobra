import Anthropic from '@anthropic-ai/sdk';
import type { ErrorCode, GenerateRequest, GenerateResult, LLMProvider } from '@sabiobra/contracts';
import { LlmError } from './ollama-provider';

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
    const messages = request.messages.flatMap((message) =>
      message.role === 'system' ? [] : [{ role: message.role, content: message.content }],
    );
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
          max_tokens: request.maxOutputTokens,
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
      return {
        content: response.content.flatMap((block) => (block.type === 'text' ? [block.text] : [])).join(''),
        finishReason: cutOff ? 'length' : response.stop_reason,
        usage: {
          promptTokens: response.usage.input_tokens,
          outputTokens: response.usage.output_tokens,
          totalDurationMs: null,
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
