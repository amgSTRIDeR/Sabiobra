import { afterEach, describe, expect, it, vi } from 'vitest';
import { OpenAICompatibleProvider } from './openai-compatible-provider';
import type { FetchFn } from './openai-compatible-provider';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

const hangingFetch: FetchFn = (_url, init) =>
  new Promise((_resolve, reject) => {
    init.signal.addEventListener('abort', () => reject(init.signal.reason));
  });

const schema = { type: 'object', properties: { title: { type: 'string' } }, required: ['title'] };
const request = {
  model: 'gpt-5-mini',
  messages: [
    { role: 'system' as const, content: 'Extract the job title.' },
    { role: 'user' as const, content: 'Backend Engineer at Example' },
  ],
  responseSchema: schema,
  maxOutputTokens: 512,
  temperature: 0,
  contextLimit: 8192,
};
const completion = {
  choices: [{ message: { role: 'assistant', content: '{"title":"Backend Engineer"}' }, finish_reason: 'stop' }],
  usage: { prompt_tokens: 40, completion_tokens: 12 },
};

function providerWith(fetchFn: FetchFn) {
  return new OpenAICompatibleProvider({ baseUrl: 'https://api.example.com/v1', apiKey: 'sk-test', fetch: fetchFn });
}

afterEach(() => {
  vi.useRealTimers();
});

describe('OpenAICompatibleProvider.generate', () => {
  it('posts a chat completion with the schema to the configured base URL', async () => {
    const fetchFn = vi.fn<FetchFn>().mockResolvedValue(jsonResponse(completion));

    await providerWith(fetchFn).generate(request);

    const [url, init] = fetchFn.mock.calls[0] ?? [];
    expect(url).toBe('https://api.example.com/v1/chat/completions');
    expect(init).toMatchObject({
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer sk-test' },
    });
    expect(JSON.parse(init?.body ?? '')).toEqual({
      model: 'gpt-5-mini',
      messages: request.messages,
      // The answer limit plus room for reasoning, which counts against max_completion_tokens.
      max_completion_tokens: 512 + 8192,
      response_format: { type: 'json_schema', json_schema: { name: 'answer', schema } },
    });
  });

  it('sends reasoning_effort only when an effort is chosen', async () => {
    const fetchFn = vi.fn<FetchFn>().mockResolvedValue(jsonResponse(completion));

    await providerWith(fetchFn).generate({ ...request, responseSchema: undefined, effort: 'low' });

    const body = JSON.parse(fetchFn.mock.calls[0]?.[1].body ?? '') as Record<string, unknown>;
    expect(body.reasoning_effort).toBe('low');
    expect(body).not.toHaveProperty('response_format');
    expect(body).not.toHaveProperty('temperature');
  });

  it('returns the content, finish reason and usage', async () => {
    const fetchFn = vi.fn<FetchFn>().mockResolvedValue(jsonResponse(completion));

    await expect(providerWith(fetchFn).generate(request)).resolves.toEqual({
      content: '{"title":"Backend Engineer"}',
      finishReason: 'stop',
      usage: { promptTokens: 40, outputTokens: 12, totalDurationMs: null },
    });
  });

  it('keeps finish reason "length" for a cut-off answer', async () => {
    const fetchFn = vi
      .fn<FetchFn>()
      .mockResolvedValue(jsonResponse({ choices: [{ message: { content: '{"ti' }, finish_reason: 'length' }] }));

    await expect(providerWith(fetchFn).generate(request)).resolves.toMatchObject({
      finishReason: 'length',
      usage: { promptTokens: null, outputTokens: null },
    });
  });

  it('throws PROVIDER_REFUSED when the model declines', async () => {
    const fetchFn = vi
      .fn<FetchFn>()
      .mockResolvedValue(
        jsonResponse({ choices: [{ message: { content: null, refusal: 'I cannot help' }, finish_reason: 'stop' }] }),
      );

    await expect(providerWith(fetchFn).generate(request)).rejects.toMatchObject({
      code: 'PROVIDER_REFUSED',
      provider: 'openai-compatible',
    });
  });

  it.each([
    [401, 'PROVIDER_AUTH_FAILED'],
    [403, 'PROVIDER_AUTH_FAILED'],
    [404, 'MODEL_NOT_FOUND'],
    [429, 'PROVIDER_RATE_LIMITED'],
    [500, 'RUNTIME_UNAVAILABLE'],
  ])('maps HTTP %i to %s', async (status, code) => {
    const fetchFn = vi.fn<FetchFn>().mockResolvedValue(jsonResponse({ error: { message: 'no' } }, status));

    await expect(providerWith(fetchFn).generate(request)).rejects.toMatchObject({
      name: 'LlmError',
      code,
      httpStatus: status,
      provider: 'openai-compatible',
    });
  });

  it.each([
    ['an unreachable server', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['a body that is not JSON', () => Promise.resolve(new Response('<html>', { status: 200 }))],
    ['a response without choices', () => Promise.resolve(jsonResponse({ choices: [] }))],
  ])('throws RUNTIME_UNAVAILABLE on %s', async (_case, respond) => {
    const fetchFn = vi.fn<FetchFn>(respond);

    await expect(providerWith(fetchFn).generate(request)).rejects.toMatchObject({
      code: 'RUNTIME_UNAVAILABLE',
      provider: 'openai-compatible',
    });
  });

  it('gives up after 300 seconds with MODEL_TIMEOUT', async () => {
    vi.useFakeTimers();
    const result = providerWith(hangingFetch)
      .generate(request)
      .catch((caught: unknown) => caught);

    await vi.advanceTimersByTimeAsync(300_000);

    await expect(result).resolves.toMatchObject({ code: 'MODEL_TIMEOUT' });
  });

  it('throws CANCELLED when the caller aborts', async () => {
    const controller = new AbortController();
    const result = providerWith(hangingFetch).generate(request, controller.signal);

    controller.abort();

    await expect(result).rejects.toMatchObject({ code: 'CANCELLED' });
  });
});

describe('OpenAICompatibleProvider with cache breakpoints', () => {
  it('sends continued messages joined into one text, since caching there is automatic by prefix', async () => {
    const fetchFn = vi.fn<FetchFn>().mockResolvedValue(jsonResponse(completion));

    await providerWith(fetchFn).generate({
      ...request,
      messages: [
        { role: 'system', content: 'Rules.' },
        { role: 'user', content: 'Reminder.\n\n', cacheBreakpoint: true },
        { role: 'user', content: '<x>{}</x>' },
      ],
    });

    expect(JSON.parse(fetchFn.mock.calls[0]?.[1].body ?? '').messages).toEqual([
      { role: 'system', content: 'Rules.' },
      { role: 'user', content: 'Reminder.\n\n<x>{}</x>' },
    ]);
  });
});
