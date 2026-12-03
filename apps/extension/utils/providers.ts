import type { ModelChoice, ProviderSettings } from '@sabiobra/contracts';
import {
  ANTHROPIC_ORIGIN,
  AnthropicProvider,
  LlmError,
  OllamaProvider,
  OpenAICompatibleProvider,
  type Providers,
} from '@sabiobra/llm';
import { originPattern } from './provider-setting';

/** The local provider; it only ever calls the fixed loopback endpoint. */
export const ollama = new OllamaProvider((url, init) => fetch(url, init));

/** Cloud providers exist only for what the user configured (ADR 0002). */
export function buildProviders(settings: ProviderSettings): Providers {
  return {
    ollama,
    ...(settings.anthropic && { anthropic: new AnthropicProvider({ apiKey: settings.anthropic.apiKey }) }),
    ...(settings.openaiCompatible && {
      openaiCompatible: new OpenAICompatibleProvider({ ...settings.openaiCompatible, fetch: (url, init) => fetch(url, init) }),
    }),
  };
}

/** The host permission a cloud choice needs, or null for a local model. */
export function cloudOriginPattern(choice: ModelChoice, settings: ProviderSettings): string | null {
  if (choice.provider === 'ollama') return null;
  const url = choice.provider === 'anthropic' ? (settings.anthropic && ANTHROPIC_ORIGIN) : settings.openaiCompatible?.baseUrl;
  if (url === undefined) {
    throw new LlmError('PROVIDER_AUTH_FAILED', 'The provider of the chosen model is not configured', {
      provider: choice.provider,
    });
  }
  return originPattern(url);
}

/**
 * Checks before a run that every chosen cloud provider is configured and its exact origin granted,
 * so a missing grant gives a clear error instead of a failed request.
 */
export async function checkCloudAccess(
  choices: ModelChoice[],
  settings: ProviderSettings,
  contains: (originPattern: string) => Promise<boolean>,
): Promise<void> {
  const needed = new Map<string, ModelChoice['provider']>();
  for (const choice of choices) {
    const pattern = cloudOriginPattern(choice, settings);
    if (pattern !== null) needed.set(pattern, choice.provider);
  }
  for (const [pattern, provider] of needed) {
    if (!(await contains(pattern))) {
      throw new LlmError('PROVIDER_PERMISSION_REQUIRED', 'The provider origin is not granted', { provider });
    }
  }
}

/** A short label for progress and status lines; cloud models name the host their data goes to. */
export function modelLabel(choice: ModelChoice, settings: ProviderSettings): string {
  const pattern = cloudOriginPattern(choice, settings);
  return pattern === null ? `${choice.model}, local` : `${choice.model} via ${new URL(pattern.slice(0, -2)).host}`;
}
