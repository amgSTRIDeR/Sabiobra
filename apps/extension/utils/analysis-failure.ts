import type { ErrorCode } from '@sabiobra/contracts';
import { JobExtractionError } from '@sabiobra/job-analyzer';
import { LlmError } from '@sabiobra/llm';

/** `diagnostic` holds only the error code and HTTP status, so it is safe for the local console. */
export type AnalysisFailure = { kind: 'cancelled' } | { kind: 'failed'; message: string; diagnostic: string };

// Fixed texts only: internal messages may describe page content (PROJECT.md §13).
const MESSAGES: Partial<Record<ErrorCode, string>> = {
  RUNTIME_UNAVAILABLE: 'Ollama stopped responding. Make sure it is running, then try again.',
  MODEL_NOT_FOUND: 'The chosen model is no longer installed in Ollama. Choose another model, or install it again.',
  MODEL_TIMEOUT: 'The model did not finish within 5 minutes. Try a smaller model or a shorter page.',
  SCHEMA_INVALID: 'The model returned an invalid result. Try again, or choose another model.',
};

export function originRejectedMessage(extensionId: string): string {
  return `Ollama refuses requests from this extension. Set OLLAMA_ORIGINS=chrome-extension://${extensionId} for Ollama, restart it, then try again.`;
}

export function analysisFailure(error: unknown, extensionId: string): AnalysisFailure {
  if (error instanceof LlmError || error instanceof JobExtractionError) {
    if (error.code === 'CANCELLED') return { kind: 'cancelled' };
    const httpStatus = error instanceof LlmError ? error.httpStatus : null;
    const message = httpStatus === 403 ? originRejectedMessage(extensionId) : MESSAGES[error.code];
    if (message !== undefined) {
      const diagnostic = httpStatus === null ? error.code : `${error.code} (HTTP ${httpStatus})`;
      return { kind: 'failed', message, diagnostic };
    }
  }
  throw error;
}
