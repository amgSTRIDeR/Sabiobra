import { OutputTruncatedError, SchemaInvalidError, type ErrorCode, type ProviderId } from '@sabiobra/contracts';
import { LlmError } from '@sabiobra/llm';

/** `diagnostic` holds only the error code, HTTP status and provider, so it is safe for the local console. */
export type AnalysisFailure = { kind: 'cancelled' } | { kind: 'failed'; message: string; diagnostic: string };

const CLOUD_NAMES: Record<Exclude<ProviderId, 'ollama'>, string> = {
  anthropic: 'The Claude API',
  'openai-compatible': 'The OpenAI-compatible API',
};

// Fixed texts only: internal messages may describe page content (PROJECT.md §13).
const LOCAL_MESSAGES: Partial<Record<ErrorCode, string>> = {
  RUNTIME_UNAVAILABLE: 'Ollama stopped responding. Make sure it is running, then try again.',
  MODEL_NOT_FOUND: 'The chosen model is no longer installed in Ollama. Choose another model, or install it again.',
  MODEL_TIMEOUT: 'The model did not finish within 5 minutes. Try a smaller model or a shorter page.',
  SCHEMA_INVALID: 'The model returned an invalid result. Try again, or choose another model.',
  OUTPUT_TRUNCATED: 'The model answer was cut off by the output limit. Try again, or choose another model.',
};

function cloudMessages(name: string): Partial<Record<ErrorCode, string>> {
  return {
    RUNTIME_UNAVAILABLE: `${name} is not reachable or failed. Check your connection, then try again.`,
    MODEL_NOT_FOUND: `${name} does not know this model. Check the model name in Models.`,
    MODEL_TIMEOUT: `${name} did not answer within 5 minutes. Try again, or choose another model.`,
    SCHEMA_INVALID: LOCAL_MESSAGES.SCHEMA_INVALID,
    OUTPUT_TRUNCATED: LOCAL_MESSAGES.OUTPUT_TRUNCATED,
    PROVIDER_AUTH_FAILED: `${name} rejected the API key, or no key is set. Check the key in Models.`,
    PROVIDER_RATE_LIMITED: `${name} reports a rate or spending limit. Wait a little, or check your plan.`,
    PROVIDER_REFUSED: `The model declined this request. Try another model for this step.`,
    PROVIDER_PERMISSION_REQUIRED: `Sabiobra has no access to ${name}. Save the provider in Models again to allow it.`,
  };
}

export function originRejectedMessage(extensionId: string): string {
  return `Ollama refuses requests from this extension. Set OLLAMA_ORIGINS=chrome-extension://${extensionId} for Ollama, restart it, then try again.`;
}

export function analysisFailure(error: unknown, extensionId: string): AnalysisFailure {
  if (error instanceof LlmError || error instanceof SchemaInvalidError || error instanceof OutputTruncatedError) {
    if (error.code === 'CANCELLED') return { kind: 'cancelled' };
    const httpStatus = error instanceof LlmError ? error.httpStatus : null;
    const provider: ProviderId = error instanceof LlmError ? error.provider : 'ollama';
    const message =
      provider === 'ollama'
        ? httpStatus === 403
          ? originRejectedMessage(extensionId)
          : LOCAL_MESSAGES[error.code]
        : cloudMessages(CLOUD_NAMES[provider])[error.code];
    if (message !== undefined) {
      const details = [...(httpStatus === null ? [] : [`HTTP ${httpStatus}`]), ...(provider === 'ollama' ? [] : [provider])];
      const diagnostic = details.length === 0 ? error.code : `${error.code} (${details.join(', ')})`;
      return { kind: 'failed', message, diagnostic };
    }
  }
  throw error;
}
