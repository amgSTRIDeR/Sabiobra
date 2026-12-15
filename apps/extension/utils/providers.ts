import type { ModelChoice, ProviderSettings } from '@sabiobra/contracts';
import { ANTHROPIC_ORIGIN, AnthropicProvider, LlmError, type Providers } from '@sabiobra/llm';
import { originPattern } from './provider-setting';

const ANTHROPIC_HOST = new URL(ANTHROPIC_ORIGIN).host;

/** The Claude API with the user's own key; the only provider the extension offers (ADR 0004). */
export function buildProviders(settings: ProviderSettings): Providers {
  return settings.anthropic ? { anthropic: new AnthropicProvider({ apiKey: settings.anthropic.apiKey }) } : {};
}

/**
 * Checks before a run that the provider of every chosen model is configured and its exact origin
 * granted, so a missing grant gives a clear error instead of a failed request.
 */
export async function checkProviderAccess(
  choices: ModelChoice[],
  settings: ProviderSettings,
  contains: (originPattern: string) => Promise<boolean>,
): Promise<void> {
  for (const provider of new Set(choices.map((choice) => choice.provider))) {
    if (provider !== 'anthropic' || settings.anthropic === undefined) {
      throw new LlmError('PROVIDER_AUTH_FAILED', 'The provider of the chosen model is not configured', { provider });
    }
    if (!(await contains(originPattern(ANTHROPIC_ORIGIN)))) {
      throw new LlmError('PROVIDER_PERMISSION_REQUIRED', 'The provider origin is not granted', { provider });
    }
  }
}

/** A short label for progress and status lines, naming the host the data goes to. */
export function modelLabel(choice: ModelChoice): string {
  return `${choice.model} via ${ANTHROPIC_HOST}`;
}
