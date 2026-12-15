import { describe, expect, it, vi } from 'vitest';
import { SchemaInvalidError, type GenerateRequest, type GenerateResult } from '@sabiobra/contracts';
import { generateStructured } from './structured';

const request: GenerateRequest = {
  model: 'qwen3:8b',
  messages: [
    { role: 'system', content: 'rules' },
    { role: 'user', content: 'data' },
  ],
  responseSchema: { type: 'object' },
  maxOutputTokens: 512,
  temperature: 0,
  contextLimit: 8192,
};

function answer(content: string): GenerateResult {
  return { content, finishReason: 'stop', usage: { promptTokens: null, outputTokens: null, totalDurationMs: null } };
}

/** Accepts only the answer "ok"; anything else is a repairable schema error. */
function parse(result: GenerateResult): string {
  if (result.content !== 'ok') throw new SchemaInvalidError('The answer cites a block that does not exist');
  return 'parsed';
}

const signal = new AbortController().signal;

describe('generateStructured', () => {
  it('returns the parsed first answer without a second request', async () => {
    const generate = vi.fn().mockResolvedValue(answer('ok'));

    await expect(generateStructured(generate, { request, parse }, signal)).resolves.toBe('parsed');
    expect(generate).toHaveBeenCalledTimes(1);
    expect(generate).toHaveBeenCalledWith(request, signal);
  });

  it('repairs once: repeats the request with the rejection reason and returns the valid answer', async () => {
    const generate = vi.fn().mockResolvedValueOnce(answer('bad')).mockResolvedValueOnce(answer('ok'));

    await expect(generateStructured(generate, { request, parse }, signal)).resolves.toBe('parsed');

    const repair: GenerateRequest = generate.mock.calls[1]?.[0];
    expect(repair).toEqual({ ...request, messages: [...request.messages, expect.any(Object)] });
    expect(repair.messages.at(-1)).toEqual({
      role: 'user',
      content: expect.stringContaining('The answer cites a block that does not exist'),
    });
    expect(generate.mock.calls[1]?.[1]).toBe(signal);
  });

  it('keeps the invalid answer out of the repair request, so the context stays within its limit', async () => {
    const generate = vi.fn().mockResolvedValueOnce(answer('bad answer text')).mockResolvedValueOnce(answer('ok'));

    await generateStructured(generate, { request, parse }, signal);

    expect(JSON.stringify(generate.mock.calls[1]?.[0])).not.toContain('bad answer text');
  });

  it('fails with the second error when the repaired answer is invalid too', async () => {
    const generate = vi.fn().mockResolvedValue(answer('bad'));

    await expect(generateStructured(generate, { request, parse }, signal)).rejects.toBeInstanceOf(SchemaInvalidError);
    expect(generate).toHaveBeenCalledTimes(2);
  });

  it('does not repeat an answer that cannot be repaired, such as one cut off by the output limit', async () => {
    const generate = vi.fn().mockResolvedValue(answer('cut'));
    const cutOff = new SchemaInvalidError('The answer was cut off', { repairable: false });

    await expect(
      generateStructured(
        generate,
        {
          request,
          parse: () => {
            throw cutOff;
          },
        },
        signal,
      ),
    ).rejects.toBe(cutOff);
    expect(generate).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['a runtime error from the request', () => vi.fn().mockRejectedValue(new Error('runtime')), parse],
    [
      'an unexpected error from the check',
      () => vi.fn().mockResolvedValue(answer('ok')),
      () => {
        throw new TypeError('bug');
      },
    ],
  ])('passes %s through without repeating', async (_case, makeGenerate, parseFn) => {
    const generate = makeGenerate();

    await expect(generateStructured(generate, { request, parse: parseFn }, signal)).rejects.toBeInstanceOf(Error);
    expect(generate).toHaveBeenCalledTimes(1);
  });

  it('does not repair after the caller has cancelled', async () => {
    const controller = new AbortController();
    const generate = vi.fn().mockImplementation(async () => {
      controller.abort();
      return answer('bad');
    });

    await expect(generateStructured(generate, { request, parse }, controller.signal)).rejects.toBeInstanceOf(SchemaInvalidError);
    expect(generate).toHaveBeenCalledTimes(1);
  });
});
