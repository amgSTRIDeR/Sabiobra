import { joinContinued, type ErrorCode, type GenerateRequest, type GenerateResult, type LLMProvider } from '@sabiobra/contracts';
import { z } from '@sabiobra/contracts/zod';
import { LlmError } from './llm-error';
import { REASONING_ALLOWANCE_TOKENS } from './reasoning-allowance';

// Overall limit for one request.
const GENERATE_TIMEOUT_MS = 300_000;

export interface FetchInit {
  method: 'GET' | 'POST';
  signal: AbortSignal;
  headers?: Record<string, string>;
  body?: string;
}

export type FetchFn = (url: string, init: FetchInit) => Promise<Response>;

export interface OpenAICompatibleProviderOptions {
  /** Validated by `providerSettingsSchema`: https, no trailing slash, e.g. `https://api.openai.com/v1`. */
  baseUrl: string;
  apiKey: string;
  fetch: FetchFn;
}

// Providers add fields freely, so unknown fields are allowed and ignored.
const completionSchema = z.object({
  choices: z
    .array(
      z.object({
        message: z.object({ content: z.string().nullable(), refusal: z.string().nullish() }),
        finish_reason: z.string().nullish(),
      }),
    )
    .min(1),
  usage: z
    .object({ prompt_tokens: z.number().nonnegative(), completion_tokens: z.number().nonnegative() })
    .nullish(),
});

/** Opt-in cloud generation through any `/chat/completions` API (PROJECT.md §8.3). */
export class OpenAICompatibleProvider implements Pick<LLMProvider, 'id' | 'generate'> {
  readonly id = 'openai-compatible';

  constructor(private readonly options: OpenAICompatibleProviderOptions) {}

  async generate(request: GenerateRequest, signal?: AbortSignal): Promise<GenerateResult> {
    // No `temperature`: reasoning models refuse non-default values, and answers are validated anyway.
    // `max_completion_tokens` replaces the deprecated `max_tokens` in the OpenAI API.
    const body = {
      model: request.model,
      messages: joinContinued(request.messages),
      max_completion_tokens: request.maxOutputTokens + REASONING_ALLOWANCE_TOKENS,
      ...(request.effort === undefined ? {} : { reasoning_effort: request.effort }),
      ...(request.responseSchema === undefined
        ? {}
        : { response_format: { type: 'json_schema', json_schema: { name: 'answer', schema: request.responseSchema } } }),
    };

    const timeout = new AbortController();
    const timer = setTimeout(() => timeout.abort(), GENERATE_TIMEOUT_MS);
    const combined = signal ? AbortSignal.any([signal, timeout.signal]) : timeout.signal;
    let json: unknown;
    try {
      const response = await this.options.fetch(`${this.options.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.options.apiKey}` },
        body: JSON.stringify(body),
        signal: combined,
      });
      if (!response.ok) {
        throw providerError(codeForStatus(response.status), `The API responded with HTTP ${response.status}`, {
          httpStatus: response.status,
        });
      }
      json = await response.json();
    } catch (error) {
      if (error instanceof LlmError) throw error;
      if (signal?.aborted) throw providerError('CANCELLED', 'The request was cancelled', { cause: error });
      if (timeout.signal.aborted) throw providerError('MODEL_TIMEOUT', 'The API did not answer in time', { cause: error });
      throw providerError('RUNTIME_UNAVAILABLE', 'The API is not reachable', { cause: error });
    } finally {
      clearTimeout(timer);
    }

    const parsed = completionSchema.safeParse(json);
    if (!parsed.success) {
      throw providerError('RUNTIME_UNAVAILABLE', 'The API returned an unexpected response', { cause: parsed.error });
    }
    const [choice] = parsed.data.choices;
    if (choice === undefined) throw providerError('RUNTIME_UNAVAILABLE', 'The API returned no answer', {});
    if (choice.message.refusal) throw providerError('PROVIDER_REFUSED', 'The model declined the request', {});
    const usage = parsed.data.usage;
    return {
      content: choice.message.content ?? '',
      finishReason: choice.finish_reason ?? null,
      usage: {
        promptTokens: usage?.prompt_tokens ?? null,
        outputTokens: usage?.completion_tokens ?? null,
        totalDurationMs: null,
      },
    };
  }
}

function codeForStatus(status: number): ErrorCode {
  if (status === 401 || status === 403) return 'PROVIDER_AUTH_FAILED';
  if (status === 404) return 'MODEL_NOT_FOUND';
  if (status === 429) return 'PROVIDER_RATE_LIMITED';
  return 'RUNTIME_UNAVAILABLE';
}

function providerError(code: ErrorCode, message: string, options: ErrorOptions & { httpStatus?: number }): LlmError {
  return new LlmError(code, message, { ...options, provider: 'openai-compatible' });
}
