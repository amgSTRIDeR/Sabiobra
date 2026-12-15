import { describe, expect, it } from 'vitest';
import { OutputTruncatedError, SchemaInvalidError } from '@sabiobra/contracts';
import { LlmError } from '@sabiobra/llm';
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

  it.each([
    ['PROVIDER_AUTH_FAILED', /API key/],
    ['PROVIDER_RATE_LIMITED', /limit/i],
    ['PROVIDER_REFUSED', /declined/i],
    ['RUNTIME_UNAVAILABLE', /Claude API/],
    ['MODEL_NOT_FOUND', /model name/i],
  ] as const)('explains the cloud error %s with a next step, naming the provider', (code, message) => {
    const failure = analysisFailure(new LlmError(code, 'x', { provider: 'anthropic' }), EXTENSION_ID);

    expect(failure).toMatchObject({ kind: 'failed', message: expect.stringMatching(message) });
    expect(JSON.stringify(failure)).not.toMatch(/Ollama/);
  });

  it('does not take a cloud 403 for a rejected Ollama origin', () => {
    const error = new LlmError('PROVIDER_AUTH_FAILED', 'x', { httpStatus: 403, provider: 'openai-compatible' });

    expect(analysisFailure(error, EXTENSION_ID)).toMatchObject({
      message: expect.not.stringContaining('OLLAMA_ORIGINS'),
      diagnostic: 'PROVIDER_AUTH_FAILED (HTTP 403, openai-compatible)',
    });
  });

  it('explains an answer cut off by the output limit apart from an invalid one', () => {
    expect(analysisFailure(new OutputTruncatedError('internal detail'), EXTENSION_ID)).toEqual({
      kind: 'failed',
      message: expect.stringMatching(/output limit/i),
      diagnostic: 'OUTPUT_TRUNCATED',
    });
  });

  it('explains an invalid model answer', () => {
    expect(analysisFailure(new SchemaInvalidError('internal detail'), EXTENSION_ID)).toMatchObject({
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
      new SchemaInvalidError('cites block b9 of jobs.example.com'),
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
