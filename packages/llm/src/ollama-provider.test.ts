import { afterEach, describe, expect, it, vi } from 'vitest';
import { LlmError, OLLAMA_ENDPOINT, OllamaProvider, type FetchFn } from './ollama-provider';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

/** A request that never answers until its signal aborts, like an unresponsive server. */
const hangingFetch: FetchFn = (_url, init) =>
  new Promise((_resolve, reject) => {
    init.signal.addEventListener('abort', () => reject(init.signal.reason));
  });

function providerWith(fetchFn: FetchFn) {
  return new OllamaProvider(fetchFn);
}

afterEach(() => {
  vi.useRealTimers();
});

describe('OllamaProvider.health', () => {
  it('reports the version from the fixed loopback endpoint', async () => {
    const fetchFn = vi.fn<FetchFn>().mockResolvedValue(jsonResponse({ version: '0.13.1' }));

    await expect(providerWith(fetchFn).health()).resolves.toEqual({ status: 'available', version: '0.13.1' });
    expect(OLLAMA_ENDPOINT).toBe('http://127.0.0.1:11434');
    expect(fetchFn).toHaveBeenCalledWith(
      'http://127.0.0.1:11434/api/version',
      expect.objectContaining({ method: 'GET' }),
    );
  });

  it('reports unavailable when the server cannot be reached', async () => {
    const fetchFn = vi.fn<FetchFn>().mockRejectedValue(new TypeError('Failed to fetch'));

    await expect(providerWith(fetchFn).health()).resolves.toEqual({ status: 'unavailable' });
  });

  it('reports a rejected origin on HTTP 403 so the user can fix OLLAMA_ORIGINS', async () => {
    const fetchFn = vi.fn<FetchFn>().mockResolvedValue(new Response('', { status: 403 }));

    await expect(providerWith(fetchFn).health()).resolves.toEqual({ status: 'origin-rejected' });
  });

  // Chrome sends no Origin on an extension's GET, so only a POST shows whether Ollama accepts it.
  it('reports a rejected origin when GET works but a POST is refused with 403', async () => {
    const fetchFn = vi.fn<FetchFn>(async (url, init) =>
      init.method === 'GET' ? jsonResponse({ version: '0.13.1' }) : new Response('', { status: 403 }),
    );

    await expect(providerWith(fetchFn).health()).resolves.toEqual({ status: 'origin-rejected' });
    expect(fetchFn).toHaveBeenLastCalledWith(
      'http://127.0.0.1:11434/api/show',
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ model: '' }) }),
    );
  });

  it('treats a refused empty model name in the origin probe as an accepted origin', async () => {
    const fetchFn = vi.fn<FetchFn>(async (_url, init) =>
      init.method === 'GET' ? jsonResponse({ version: '0.13.1' }) : jsonResponse({ error: 'model is required' }, 400),
    );

    await expect(providerWith(fetchFn).health()).resolves.toEqual({ status: 'available', version: '0.13.1' });
  });

  it('reports unavailable when the origin probe cannot reach the server', async () => {
    const fetchFn = vi.fn<FetchFn>(async (_url, init) => {
      if (init.method === 'GET') return jsonResponse({ version: '0.13.1' });
      throw new TypeError('Failed to fetch');
    });

    await expect(providerWith(fetchFn).health()).resolves.toEqual({ status: 'unavailable' });
  });

  it.each([
    ['a server error', () => new Response('', { status: 500 })],
    ['a body that is not JSON', () => new Response('<html>', { status: 200 })],
    ['a body without a version', () => jsonResponse({ name: 'something else' })],
  ])('reports unavailable on %s', async (_case, makeResponse) => {
    const fetchFn = vi.fn<FetchFn>().mockResolvedValue(makeResponse());

    await expect(providerWith(fetchFn).health()).resolves.toEqual({ status: 'unavailable' });
  });

  it('gives up after 5 seconds and aborts the request', async () => {
    vi.useFakeTimers();
    const fetchFn = vi.fn<FetchFn>(hangingFetch);

    const health = providerWith(fetchFn).health();
    await vi.advanceTimersByTimeAsync(4_999);
    expect(fetchFn.mock.calls[0]?.[1].signal.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);

    await expect(health).resolves.toEqual({ status: 'unavailable' });
    expect(fetchFn.mock.calls[0]?.[1].signal.aborted).toBe(true);
  });

  it('throws CANCELLED when the caller aborts', async () => {
    const controller = new AbortController();
    const health = providerWith(hangingFetch).health(controller.signal);

    controller.abort();

    await expect(health).rejects.toMatchObject({ name: 'LlmError', code: 'CANCELLED' });
  });
});

describe('OllamaProvider.listModels', () => {
  const qwen = {
    name: 'qwen3:8b',
    model: 'qwen3:8b',
    digest: 'sha256-qwen',
    size: 5_225_388_164,
    details: { family: 'qwen3', parameter_size: '8.2B', quantization_level: 'Q4_K_M' },
  };

  it('maps installed models sorted by name', async () => {
    const fetchFn = vi.fn<FetchFn>().mockResolvedValue(
      jsonResponse({ models: [qwen, { name: 'llama3.2:3b', digest: 'sha256-llama', size: 2_000 }] }),
    );

    await expect(providerWith(fetchFn).listModels()).resolves.toEqual([
      { name: 'llama3.2:3b', digest: 'sha256-llama', sizeBytes: 2_000, parameterSize: null, quantization: null },
      { name: 'qwen3:8b', digest: 'sha256-qwen', sizeBytes: 5_225_388_164, parameterSize: '8.2B', quantization: 'Q4_K_M' },
    ]);
    expect(fetchFn).toHaveBeenCalledWith('http://127.0.0.1:11434/api/tags', expect.objectContaining({ method: 'GET' }));
  });

  it('excludes cloud models', async () => {
    const fetchFn = vi.fn<FetchFn>().mockResolvedValue(
      jsonResponse({
        models: [
          qwen,
          { name: 'gpt-oss:120b-cloud', digest: 'd1', size: 300 },
          { name: 'qwen3-coder:cloud', digest: 'd2', size: 300 },
          { name: 'renamed:latest', digest: 'd3', size: 300, remote_host: 'https://ollama.com:443' },
          { name: 'other:latest', digest: 'd4', size: 300, remote_model: 'deepseek-v3.1:671b' },
        ],
      }),
    );

    const names = (await providerWith(fetchFn).listModels()).map((model) => model.name);

    expect(names).toEqual(['qwen3:8b']);
  });

  it('keeps local models whose name merely contains "cloud"', async () => {
    const fetchFn = vi.fn<FetchFn>().mockResolvedValue(
      jsonResponse({ models: [{ name: 'cloudy-model:7b', digest: 'd', size: 1 }] }),
    );

    const names = (await providerWith(fetchFn).listModels()).map((model) => model.name);

    expect(names).toEqual(['cloudy-model:7b']);
  });

  it.each([
    ['an unreachable server', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['a malformed model list', () => Promise.resolve(jsonResponse({ models: [{ name: 42 }] }))],
    ['an error status', () => Promise.resolve(new Response('', { status: 500 }))],
  ])('throws RUNTIME_UNAVAILABLE on %s', async (_case, respond) => {
    const fetchFn = vi.fn<FetchFn>(respond);

    const error = await providerWith(fetchFn).listModels().catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(LlmError);
    expect(error).toMatchObject({ code: 'RUNTIME_UNAVAILABLE' });
  });
});

describe('OllamaProvider.generate', () => {
  const schema = { type: 'object', properties: { title: { type: 'string' } }, required: ['title'] };
  const request = {
    model: 'qwen3:8b',
    messages: [
      { role: 'system' as const, content: 'Extract the job title.' },
      { role: 'user' as const, content: 'Backend Engineer at Example' },
    ],
    responseSchema: schema,
    maxOutputTokens: 512,
    temperature: 0,
    contextLimit: 8192,
  };
  const chatResponse = {
    model: 'qwen3:8b',
    message: { role: 'assistant', content: '{"title":"Backend Engineer"}' },
    done: true,
    done_reason: 'stop',
    total_duration: 2_500_000_000,
    prompt_eval_count: 40,
    eval_count: 12,
  };

  it('posts a non-streaming chat request with the schema to the fixed endpoint', async () => {
    const fetchFn = vi.fn<FetchFn>().mockResolvedValue(jsonResponse(chatResponse));

    await providerWith(fetchFn).generate(request);

    const [url, init] = fetchFn.mock.calls[0] ?? [];
    expect(url).toBe('http://127.0.0.1:11434/api/chat');
    expect(init).toMatchObject({ method: 'POST', headers: { 'Content-Type': 'application/json' } });
    expect(JSON.parse(init?.body ?? '')).toEqual({
      model: 'qwen3:8b',
      messages: request.messages,
      format: schema,
      stream: false,
      think: false,
      options: { temperature: 0, num_predict: 512, num_ctx: 8192 },
    });
  });

  it('omits format when no schema is given', async () => {
    const fetchFn = vi.fn<FetchFn>().mockResolvedValue(jsonResponse(chatResponse));

    await providerWith(fetchFn).generate({ ...request, responseSchema: undefined });

    expect(JSON.parse(fetchFn.mock.calls[0]?.[1].body ?? '')).not.toHaveProperty('format');
  });

  it('returns the content, finish reason and usage', async () => {
    const fetchFn = vi.fn<FetchFn>().mockResolvedValue(jsonResponse(chatResponse));

    await expect(providerWith(fetchFn).generate(request)).resolves.toEqual({
      content: '{"title":"Backend Engineer"}',
      finishReason: 'stop',
      usage: { promptTokens: 40, outputTokens: 12, totalDurationMs: 2_500 },
    });
  });

  it('reports a cut-off answer as finish reason "length"', async () => {
    const fetchFn = vi.fn<FetchFn>().mockResolvedValue(jsonResponse({ ...chatResponse, done_reason: 'length' }));

    await expect(providerWith(fetchFn).generate(request)).resolves.toMatchObject({ finishReason: 'length' });
  });

  it('leaves usage fields null when Ollama omits them', async () => {
    const { total_duration: _d, prompt_eval_count: _p, eval_count: _e, ...bare } = chatResponse;
    const fetchFn = vi.fn<FetchFn>().mockResolvedValue(jsonResponse(bare));

    await expect(providerWith(fetchFn).generate(request)).resolves.toMatchObject({
      usage: { promptTokens: null, outputTokens: null, totalDurationMs: null },
    });
  });

  it('keeps the HTTP status of a refused request so the UI can explain a rejected origin', async () => {
    const fetchFn = vi.fn<FetchFn>().mockResolvedValue(new Response('', { status: 403 }));

    await expect(providerWith(fetchFn).generate(request)).rejects.toMatchObject({
      code: 'RUNTIME_UNAVAILABLE',
      httpStatus: 403,
    });
  });

  it('throws MODEL_NOT_FOUND on HTTP 404', async () => {
    const fetchFn = vi.fn<FetchFn>().mockResolvedValue(jsonResponse({ error: "model 'qwen3:8b' not found" }, 404));

    await expect(providerWith(fetchFn).generate(request)).rejects.toMatchObject({
      name: 'LlmError',
      code: 'MODEL_NOT_FOUND',
    });
  });

  it.each([
    ['an unreachable server', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['a server error', () => Promise.resolve(new Response('', { status: 500 }))],
    ['a rejected origin', () => Promise.resolve(new Response('', { status: 403 }))],
    ['a body that is not JSON', () => Promise.resolve(new Response('<html>', { status: 200 }))],
    ['an unfinished response', () => Promise.resolve(jsonResponse({ ...chatResponse, done: false }))],
    ['a response without a message', () => Promise.resolve(jsonResponse({ done: true }))],
  ])('throws RUNTIME_UNAVAILABLE on %s', async (_case, respond) => {
    const fetchFn = vi.fn<FetchFn>(respond);

    await expect(providerWith(fetchFn).generate(request)).rejects.toMatchObject({
      name: 'LlmError',
      code: 'RUNTIME_UNAVAILABLE',
    });
  });

  it('gives up after 300 seconds with MODEL_TIMEOUT and aborts the request', async () => {
    vi.useFakeTimers();
    const fetchFn = vi.fn<FetchFn>(hangingFetch);

    const result = providerWith(fetchFn).generate(request).catch((caught: unknown) => caught);
    await vi.advanceTimersByTimeAsync(299_999);
    expect(fetchFn.mock.calls[0]?.[1].signal.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);

    await expect(result).resolves.toMatchObject({ name: 'LlmError', code: 'MODEL_TIMEOUT' });
    expect(fetchFn.mock.calls[0]?.[1].signal.aborted).toBe(true);
  });

  it('throws CANCELLED when the caller aborts', async () => {
    const controller = new AbortController();
    const result = providerWith(hangingFetch).generate(request, controller.signal);

    controller.abort();

    await expect(result).rejects.toMatchObject({ name: 'LlmError', code: 'CANCELLED' });
  });
});

describe('OllamaProvider with cache breakpoints', () => {
  it('sends continued messages joined into the same text as before, so the local prompt is unchanged', async () => {
    const fetchFn = vi.fn<FetchFn>().mockResolvedValue(
      jsonResponse({ message: { content: '{}' }, done: true }),
    );

    await providerWith(fetchFn).generate({
      model: 'qwen3:8b',
      messages: [
        { role: 'system', content: 'Rules.' },
        { role: 'user', content: 'Reminder.\n\n', cacheBreakpoint: true },
        { role: 'user', content: '<x>{}</x>' },
      ],
      maxOutputTokens: 10,
      temperature: 0,
      contextLimit: 100,
    });

    expect(JSON.parse(fetchFn.mock.calls[0]?.[1].body ?? '').messages).toEqual([
      { role: 'system', content: 'Rules.' },
      { role: 'user', content: 'Reminder.\n\n<x>{}</x>' },
    ]);
  });
});
