import type { GenerateRequest, GenerateResult, LLMProvider, ModelChoice } from '@sabiobra/contracts';
import { LlmError } from './llm-error';

type Generator = Pick<LLMProvider, 'generate'>;

/** Providers are present only when configured; the extension configures Anthropic only (ADR 0004). */
export interface Providers {
  anthropic?: Generator;
  openaiCompatible?: Generator;
}

/**
 * A `Generate` bound to one model choice. It calls exactly that provider; a failure is never
 * retried on another one.
 */
export function generateFor(
  choice: ModelChoice,
  providers: Providers,
): (request: GenerateRequest, signal: AbortSignal) => Promise<GenerateResult> {
  return async (request, signal) => {
    const provider = choice.provider === 'anthropic' ? providers.anthropic : providers.openaiCompatible;
    if (provider === undefined) {
      throw new LlmError('PROVIDER_AUTH_FAILED', 'The provider of the chosen model is not configured', {
        provider: choice.provider,
      });
    }
    const { effort: _requested, ...rest } = request;
    return provider.generate(
      { ...rest, model: choice.model, ...(choice.effort === undefined ? {} : { effort: choice.effort }) },
      signal,
    );
  };
}
