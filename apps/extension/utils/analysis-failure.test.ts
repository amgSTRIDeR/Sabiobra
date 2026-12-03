import { describe, expect, it } from 'vitest';
import { LlmError } from '@sabiobra/llm';
import { JobExtractionError } from '@sabiobra/job-analyzer';
import { analysisFailure } from './analysis-failure';

const EXTENSION_ID = 'abcdefghijklmnopabcdefghijklmnop';

describe('analysisFailure', () => {
  it('reports a cancellation separately from failures', () => {
    expect(analysisFailure(new LlmError('CANCELLED', 'The request was cancelled'), EXTENSION_ID)).toEqual({
      kind: 'cancelled',
    });
  });

  it.each([
    ['RUNTIME_UNAVAILABLE', /Ollama/],
    ['MODEL_NOT_FOUND', /choose another model/i],
    ['MODEL_TIMEOUT', /smaller model/i],
  ] as const)('explains the runtime error %s with a next step', (code, message) => {
    expect(analysisFailure(new LlmError(code, 'internal detail'), EXTENSION_ID)).toMatchObject({
      kind: 'failed',
      message: expect.stringMatching(message),
    });
  });

  it('tells how to allow the extension when Ollama rejects its origin', () => {
    const error = new LlmError('RUNTIME_UNAVAILABLE', 'Ollama responded with HTTP 403', { httpStatus: 403 });

    expect(analysisFailure(error, EXTENSION_ID)).toMatchObject({
      kind: 'failed',
      message: expect.stringContaining(`OLLAMA_ORIGINS=chrome-extension://${EXTENSION_ID}`),
    });
  });

  it('explains an invalid model answer', () => {
    expect(analysisFailure(new JobExtractionError('SCHEMA_INVALID', 'internal detail'), EXTENSION_ID)).toMatchObject({
      kind: 'failed',
      message: expect.stringMatching(/invalid result/i),
    });
  });

  it.each([
    ['an HTTP error', new LlmError('RUNTIME_UNAVAILABLE', 'x', { httpStatus: 500 }), 'RUNTIME_UNAVAILABLE (HTTP 500)'],
    ['an error without HTTP status', new LlmError('MODEL_TIMEOUT', 'x'), 'MODEL_TIMEOUT'],
  ])('gives a diagnostic for the console with only the code and status for %s', (_case, error, diagnostic) => {
    expect(analysisFailure(error, EXTENSION_ID)).toMatchObject({ diagnostic });
  });

  it('never shows the internal error message, which may describe page content', () => {
    const failure = analysisFailure(
      new JobExtractionError('SCHEMA_INVALID', 'cites block b9 of jobs.example.com'),
      EXTENSION_ID,
    );

    expect(JSON.stringify(failure)).not.toContain('example.com');
  });

  it.each([
    ['an unexpected error', new TypeError('bug')],
    ['an error code analysis never produces', new LlmError('PROFILE_REQUIRED', 'x')],
  ])('rethrows %s instead of hiding it', (_case, error) => {
    expect(() => analysisFailure(error, EXTENSION_ID)).toThrow(error);
  });
});
