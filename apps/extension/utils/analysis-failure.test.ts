import { describe, expect, it } from 'vitest';
import { OutputTruncatedError, SchemaInvalidError } from '@sabiobra/contracts';
import { LlmError } from '@sabiobra/llm';
import { analysisFailure, noteFailedStep } from './analysis-failure';

const claudeError = (code: ConstructorParameters<typeof LlmError>[0], httpStatus?: number) =>
  new LlmError(code, 'internal detail', { provider: 'anthropic', ...(httpStatus === undefined ? {} : { httpStatus }) });

describe('analysisFailure', () => {
  it('reports a cancellation separately from failures', () => {
    expect(analysisFailure(claudeError('CANCELLED'))).toEqual({ kind: 'cancelled' });
  });

  it.each([
    ['PROVIDER_AUTH_FAILED', /API key/],
    ['PROVIDER_RATE_LIMITED', /limit/i],
    ['PROVIDER_REFUSED', /declined/i],
    ['PROVIDER_PERMISSION_REQUIRED', /allow/i],
    ['RUNTIME_UNAVAILABLE', /Claude API/],
    ['MODEL_NOT_FOUND', /model name/i],
    ['MODEL_TIMEOUT', /5 minutes/],
  ] as const)('explains %s with a next step, naming the provider', (code, message) => {
    expect(analysisFailure(claudeError(code))).toMatchObject({ kind: 'failed', message: expect.stringMatching(message) });
  });

  it('names an OpenAI-compatible API when that one failed', () => {
    const error = new LlmError('PROVIDER_AUTH_FAILED', 'x', { httpStatus: 403, provider: 'openai-compatible' });

    expect(analysisFailure(error)).toMatchObject({
      message: expect.stringContaining('OpenAI-compatible'),
      diagnostic: 'PROVIDER_AUTH_FAILED (HTTP 403, openai-compatible)',
    });
  });

  it('names in the diagnostic the step that failed, never the internal message', () => {
    const invalid = new SchemaInvalidError('The model cites "Senior Go engineer", which is not on the page');
    const unavailable = claudeError('RUNTIME_UNAVAILABLE', 503);
    noteFailedStep(invalid, 'checking your criteria (2/5)');
    noteFailedStep(unavailable, 'reading the job');

    expect(analysisFailure(invalid)).toMatchObject({ diagnostic: 'SCHEMA_INVALID at "checking your criteria (2/5)"' });
    expect(analysisFailure(unavailable)).toMatchObject({
      diagnostic: 'RUNTIME_UNAVAILABLE (HTTP 503, anthropic) at "reading the job"',
    });
  });

  it('keeps the first step noted, where the error came from', () => {
    const error = new OutputTruncatedError('x');
    noteFailedStep(error, 'reading the job');
    noteFailedStep(error, 'writing the CV');

    expect(analysisFailure(error)).toMatchObject({ diagnostic: 'OUTPUT_TRUNCATED at "reading the job"' });
  });

  it('explains an answer cut off by the output limit apart from an invalid one', () => {
    expect(analysisFailure(new OutputTruncatedError('internal detail'))).toEqual({
      kind: 'failed',
      message: expect.stringMatching(/output limit/i),
      diagnostic: 'OUTPUT_TRUNCATED',
    });
  });

  it('explains an invalid model answer', () => {
    expect(analysisFailure(new SchemaInvalidError('internal detail'))).toMatchObject({
      kind: 'failed',
      message: expect.stringMatching(/invalid result/i),
    });
  });

  it.each([
    ['an HTTP error', claudeError('RUNTIME_UNAVAILABLE', 500), 'RUNTIME_UNAVAILABLE (HTTP 500, anthropic)'],
    ['an error without HTTP status', claudeError('MODEL_TIMEOUT'), 'MODEL_TIMEOUT (anthropic)'],
  ])('gives a diagnostic for the console with only the code, status and provider for %s', (_case, error, diagnostic) => {
    expect(analysisFailure(error)).toMatchObject({ diagnostic });
  });

  it('never shows the internal error message, which may describe page content', () => {
    const failure = analysisFailure(new SchemaInvalidError('cites block b9 of jobs.example.com'));

    expect(JSON.stringify(failure)).not.toContain('example.com');
  });

  it.each([
    ['an unexpected error', new TypeError('bug')],
    ['an error code analysis never produces', claudeError('PROFILE_REQUIRED')],
  ])('rethrows %s instead of hiding it', (_case, error) => {
    expect(() => analysisFailure(error)).toThrow(error);
  });
});
