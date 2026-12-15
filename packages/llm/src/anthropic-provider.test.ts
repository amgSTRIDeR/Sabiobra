import { afterEach, describe, expect, it, vi } from 'vitest';
import { AnthropicProvider } from './anthropic-provider';
import { LlmError } from './ollama-provider';

type Fetch = (url: string | URL | Request, init?: RequestInit) => Promise<Response>;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

const schema = { type: 'object', properties: { title: { type: 'string' } }, required: ['title'] };
const request = {
  model: 'claude-sonnet-5-5',
  messages: [
    { role: 'system' as const, content: 'Extract the job title.' },
    { role: 'user' as const, content: 'Backend Engineer at Example' },
  ],
  responseSchema: schema,
  maxOutputTokens: 512,
  temperature: 0,
  contextLimit: 8192,
};
const message = {
  id: 'msg_1',
  type: 'message',
  role: 'assistant',
  model: 'claude-sonnet-5-5',
  content: [{ type: 'text', text: '{"title":"Backend Engineer"}' }],
  stop_reason: 'end_turn',
  stop_sequence: null,
  usage: { input_tokens: 40, output_tokens: 12 },
};

function providerWith(fetchFn: Fetch) {
  return new AnthropicProvider({ apiKey: 'sk-ant-test', fetch: fetchFn });
}

function sentBody(fetchFn: ReturnType<typeof vi.fn<Fetch>>): Record<string, unknown> {
  return JSON.parse(String(fetchFn.mock.calls[0]?.[1]?.body)) as Record<string, unknown>;
}

afterEach(() => {
  vi.useRealTimers();
});

describe('AnthropicProvider.generate', () => {
  it('posts the system prompt, messages and the schema as structured output', async () => {
    const fetchFn = vi.fn<Fetch>().mockResolvedValue(jsonResponse(message));

    await providerWith(fetchFn).generate(request);

    expect(String(fetchFn.mock.calls[0]?.[0])).toBe('https://api.anthropic.com/v1/messages');
    expect(sentBody(fetchFn)).toEqual({
      model: 'claude-sonnet-5-5',
      // The answer limit plus room for thinking, which counts against max_tokens.
      max_tokens: 512 + 8192,
      system: 'Extract the job title.',
      messages: [{ role: 'user', content: 'Backend Engineer at Example' }],
      output_config: { format: { type: 'json_schema', schema } },
    });
  });

  it('sends the key and never a sampling parameter, which the current API version rejects', async () => {
    const fetchFn = vi.fn<Fetch>().mockResolvedValue(jsonResponse(message));

    await providerWith(fetchFn).generate({ ...request, temperature: 0.2 });

    const headers = new Headers(fetchFn.mock.calls[0]?.[1]?.headers);
    expect(headers.get('authorization')).toBe('Bearer sk-ant-test');
    expect(sentBody(fetchFn)).not.toHaveProperty('temperature');
  });

  it('passes the effort and omits format when no schema is given', async () => {
    const fetchFn = vi.fn<Fetch>().mockResolvedValue(jsonResponse(message));

    await providerWith(fetchFn).generate({ ...request, responseSchema: undefined, effort: 'low' });

    expect(sentBody(fetchFn).output_config).toEqual({ effort: 'low' });
  });

  it('omits output_config when there is neither a schema nor an effort', async () => {
    const fetchFn = vi.fn<Fetch>().mockResolvedValue(jsonResponse(message));

    await providerWith(fetchFn).generate({ ...request, responseSchema: undefined });

    expect(sentBody(fetchFn)).not.toHaveProperty('output_config');
  });

  it('returns the text, finish reason and usage', async () => {
    const fetchFn = vi.fn<Fetch>().mockResolvedValue(jsonResponse(message));

    await expect(providerWith(fetchFn).generate(request)).resolves.toEqual({
      content: '{"title":"Backend Engineer"}',
      finishReason: 'end_turn',
      usage: { promptTokens: 40, outputTokens: 12, totalDurationMs: null },
    });
  });

  it('reports an answer cut off by the output limit as finish reason "length"', async () => {
    const fetchFn = vi.fn<Fetch>().mockResolvedValue(jsonResponse({ ...message, stop_reason: 'max_tokens' }));

    await expect(providerWith(fetchFn).generate(request)).resolves.toMatchObject({ finishReason: 'length' });
  });

  it('throws PROVIDER_REFUSED when the model declines, instead of a repairable invalid answer', async () => {
    const fetchFn = vi.fn<Fetch>().mockResolvedValue(
      jsonResponse({ ...message, content: [], stop_reason: 'refusal' }),
    );

    await expect(providerWith(fetchFn).generate(request)).rejects.toMatchObject({
      name: 'LlmError',
      code: 'PROVIDER_REFUSED',
      provider: 'anthropic',
    });
  });

  it.each([
    [401, 'PROVIDER_AUTH_FAILED'],
    [403, 'PROVIDER_AUTH_FAILED'],
    [404, 'MODEL_NOT_FOUND'],
    [429, 'PROVIDER_RATE_LIMITED'],
    [500, 'RUNTIME_UNAVAILABLE'],
    [529, 'RUNTIME_UNAVAILABLE'],
  ])('maps HTTP %i to %s without retrying', async (status, code) => {
    const fetchFn = vi.fn<Fetch>(async () =>
      jsonResponse({ type: 'error', error: { type: 'error', message: 'no' } }, status),
    );

    const error = await providerWith(fetchFn).generate(request).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(LlmError);
    expect(error).toMatchObject({ code, httpStatus: status, provider: 'anthropic' });
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('throws RUNTIME_UNAVAILABLE when the API cannot be reached', async () => {
    const fetchFn = vi.fn<Fetch>().mockRejectedValue(new TypeError('Failed to fetch'));

    await expect(providerWith(fetchFn).generate(request)).rejects.toMatchObject({
      code: 'RUNTIME_UNAVAILABLE',
      provider: 'anthropic',
    });
  });

  it('throws CANCELLED when the caller aborts', async () => {
    const controller = new AbortController();
    const fetchFn = vi.fn<Fetch>(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
        }),
    );
    const result = providerWith(fetchFn).generate(request, controller.signal);

    controller.abort();

    await expect(result).rejects.toMatchObject({ code: 'CANCELLED' });
  });

  it('gives up after 300 seconds with MODEL_TIMEOUT', async () => {
    vi.useFakeTimers();
    const fetchFn = vi.fn<Fetch>(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
        }),
    );

    const result = providerWith(fetchFn).generate(request).catch((caught: unknown) => caught);
    await vi.advanceTimersByTimeAsync(300_000);

    await expect(result).resolves.toMatchObject({ code: 'MODEL_TIMEOUT' });
  });
});

describe('AnthropicProvider prompt caching', () => {
  const split = {
    ...request,
    messages: [
      { role: 'system' as const, content: 'Rules.' },
      { role: 'user' as const, content: 'Reminder.\n\n', cacheBreakpoint: true },
      { role: 'user' as const, content: '<x>\n{"facts":[],', cacheBreakpoint: true },
      { role: 'user' as const, content: '"job":{}}\n</x>' },
      { role: 'user' as const, content: 'A repair request' },
    ],
  };

  it('sends continued messages as text blocks of one turn with a cache breakpoint after each stable part', async () => {
    const fetchFn = vi.fn<Fetch>().mockResolvedValue(jsonResponse(message));

    await providerWith(fetchFn).generate(split);

    expect(sentBody(fetchFn).messages).toEqual([
      {
        role: 'user',
        content: [
          { type: 'text', text: 'Reminder.\n\n', cache_control: { type: 'ephemeral' } },
          { type: 'text', text: '<x>\n{"facts":[],', cache_control: { type: 'ephemeral' } },
          { type: 'text', text: '"job":{}}\n</x>' },
        ],
      },
      { role: 'user', content: 'A repair request' },
    ]);
  });

  it('counts cached input tokens in the prompt tokens and reports reads and writes', async () => {
    const fetchFn = vi.fn<Fetch>().mockResolvedValue(
      jsonResponse({
        ...message,
        usage: { input_tokens: 300, output_tokens: 12, cache_read_input_tokens: 4000, cache_creation_input_tokens: 700 },
      }),
    );

    await expect(providerWith(fetchFn).generate(split)).resolves.toMatchObject({
      usage: { promptTokens: 5000, outputTokens: 12, cacheReadTokens: 4000, cacheWriteTokens: 700 },
    });
  });
});
