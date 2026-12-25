import { OutputTruncatedError, SchemaInvalidError, type ErrorCode, type ProviderId } from '@sabiobra/contracts';
import { LlmError } from '@sabiobra/llm';

/** `diagnostic` holds only the error code, HTTP status and provider, so it is safe for the local console. */
export type AnalysisFailure = { kind: 'cancelled' } | { kind: 'failed'; message: string; diagnostic: string };

const PROVIDER_NAMES: Record<ProviderId, string> = {
  anthropic: 'The Claude API',
  'openai-compatible': 'The OpenAI-compatible API',
};

// Fixed texts only: internal messages may describe page content (PROJECT.md §13).
const ANSWER_MESSAGES: Partial<Record<ErrorCode, string>> = {
  SCHEMA_INVALID: 'The model returned an invalid result. Try again, or choose another model.',
  OUTPUT_TRUNCATED: 'The model answer was cut off by the output limit. Try again, or choose another model.',
};

function providerMessages(name: string): Partial<Record<ErrorCode, string>> {
  return {
    ...ANSWER_MESSAGES,
    RUNTIME_UNAVAILABLE: `${name} is not reachable or failed. Check your connection, then try again.`,
    MODEL_NOT_FOUND: `${name} does not know this model. Check the model name in Models.`,
    MODEL_TIMEOUT: `${name} did not answer within 5 minutes. Try again, or choose another model.`,
    PROVIDER_AUTH_FAILED: `${name} rejected the API key, or no key is set. Check the key in Models.`,
    PROVIDER_RATE_LIMITED: `${name} reports a rate or spending limit. Wait a little, or check your plan.`,
    PROVIDER_REFUSED: 'The model declined this request. Try another model.',
    PROVIDER_PERMISSION_REQUIRED: `Sabiobra has no access to ${name}. Save the key in Models again to allow it.`,
  };
}

// The step each error came from, such as "reading the job": fixed texts with counts and the model's name.
const failedSteps = new WeakMap<object, string>();

/** Remembers the step that threw `error`; the first one noted stays, since an error passes through outer steps. */
export function noteFailedStep(error: unknown, step: string): void {
  if (typeof error === 'object' && error !== null && !failedSteps.has(error)) failedSteps.set(error, step);
}

function at(error: object, diagnostic: string): string {
  const step = failedSteps.get(error);
  return step === undefined ? diagnostic : `${diagnostic} at "${step}"`;
}

export function analysisFailure(error: unknown): AnalysisFailure {
  if (error instanceof LlmError) {
    if (error.code === 'CANCELLED') return { kind: 'cancelled' };
    const message = providerMessages(PROVIDER_NAMES[error.provider])[error.code];
    if (message !== undefined) {
      const details = [...(error.httpStatus === null ? [] : [`HTTP ${error.httpStatus}`]), error.provider];
      return { kind: 'failed', message, diagnostic: at(error, `${error.code} (${details.join(', ')})`) };
    }
  }
  if (error instanceof SchemaInvalidError || error instanceof OutputTruncatedError) {
    const message = ANSWER_MESSAGES[error.code];
    if (message !== undefined) return { kind: 'failed', message, diagnostic: at(error, error.code) };
  }
  throw error;
}
