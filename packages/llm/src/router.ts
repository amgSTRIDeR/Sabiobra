import type { GenerateRequest, GenerateResult, LLMProvider, ModelChoice } from '@sabiobra/contracts';
import { LlmError } from './ollama-provider';

type Generator = Pick<LLMProvider, 'generate'>;

/** Cloud providers are present only when the user configured them (ADR 0002). */
export interface Providers {
  ollama: Generator;
  anthropic?: Generator;
  openaiCompatible?: Generator;
}

/**
 * A `Generate` bound to one action's model choice. It calls exactly that provider; a failure is
 * never retried on another one, local or cloud (PROJECT.md §8.3).
 */
export function generateFor(
  choice: ModelChoice,
  providers: Providers,
): (request: GenerateRequest, signal: AbortSignal) => Promise<GenerateResult> {
  return async (request, signal) => {
    const provider =
      choice.provider === 'ollama'
        ? providers.ollama
        : choice.provider === 'anthropic'
          ? providers.anthropic
          : providers.openaiCompatible;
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
