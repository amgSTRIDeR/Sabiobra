import type { ErrorCode } from '@sabiobra/contracts';
import { z } from '@sabiobra/contracts/zod';

/** The only endpoint accepted (PROJECT.md §8.1); deliberately not configurable. */
export const OLLAMA_ENDPOINT = 'http://127.0.0.1:11434';

const HEALTH_TIMEOUT_MS = 5_000;
// Overall limit from PROJECT.md §8.1. The 120 s first-token limit needs streaming and is not applied here.
const GENERATE_TIMEOUT_MS = 300_000;

const JSON_HEADERS = { 'Content-Type': 'application/json' };

export interface FetchInit {
  method: 'GET' | 'POST';
  signal: AbortSignal;
  headers?: Record<string, string>;
  body?: string;
}

export type FetchFn = (url: string, init: FetchInit) => Promise<Response>;

export type ProviderHealth =
  | { status: 'available'; version: string }
  | { status: 'unavailable' }
  // Ollama is running but refuses the extension origin: OLLAMA_ORIGINS needs the extension ID.
  | { status: 'origin-rejected' };

export interface ModelInfo {
  name: string;
  digest: string;
  sizeBytes: number;
  parameterSize: string | null;
  quantization: string | null;
}

export interface Message {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export type JsonSchema = Record<string, unknown>;

export interface GenerateRequest {
  model: string;
  messages: Message[];
  responseSchema?: JsonSchema;
  maxOutputTokens: number;
  temperature: number;
  contextLimit: number;
}

export interface GenerateResult {
  content: string;
  /** `length` means the output limit cut the answer off, so structured output is incomplete. */
  finishReason: string | null;
  usage: { promptTokens: number | null; outputTokens: number | null; totalDurationMs: number | null };
}

export class LlmError extends Error {
  override readonly name = 'LlmError';
  /** Set when Ollama answered with an error status; 403 means it rejects the extension origin. */
  readonly httpStatus: number | null;

  constructor(
    readonly code: ErrorCode,
    message: string,
    options?: ErrorOptions & { httpStatus?: number },
  ) {
    super(message, options);
    this.httpStatus = options?.httpStatus ?? null;
  }
}

// Ollama adds fields between versions, so unknown fields are allowed and ignored.
const versionSchema = z.object({ version: z.string().min(1) });

const tagsSchema = z.object({
  models: z.array(
    z.object({
      name: z.string().min(1),
      digest: z.string(),
      size: z.number().nonnegative(),
      remote_host: z.string().optional(),
      remote_model: z.string().optional(),
      details: z
        .object({
          parameter_size: z.string().optional(),
          quantization_level: z.string().optional(),
        })
        .optional(),
    }),
  ),
});

const chatSchema = z.object({
  message: z.object({ content: z.string() }),
  done: z.literal(true),
  done_reason: z.string().optional(),
  total_duration: z.number().nonnegative().optional(),
  prompt_eval_count: z.number().nonnegative().optional(),
  eval_count: z.number().nonnegative().optional(),
});

export class OllamaProvider {
  readonly id = 'ollama';

  constructor(private readonly fetchFn: FetchFn) {}

  async health(signal?: AbortSignal): Promise<ProviderHealth> {
    try {
      const { version } = versionSchema.parse(await this.getJson('/api/version', signal));
      // Chrome omits Origin on an extension's GET but sends it on POST, so only a POST shows
      // whether Ollama accepts this extension. An empty model name is refused cheaply when it does.
      const probeStatus = await this.send(
        '/api/show',
        { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ model: '' }) },
        HEALTH_TIMEOUT_MS,
        'RUNTIME_UNAVAILABLE',
        signal,
        async (response) => response.status,
      );
      if (probeStatus === 403) return { status: 'origin-rejected' };
      return { status: 'available', version };
    } catch (error) {
      if (error instanceof LlmError && error.httpStatus === 403) return { status: 'origin-rejected' };
      if (error instanceof LlmError && error.code === 'CANCELLED') throw error;
      if (error instanceof LlmError || error instanceof z.ZodError) return { status: 'unavailable' };
      throw error;
    }
  }

  async listModels(signal?: AbortSignal): Promise<ModelInfo[]> {
    const parsed = tagsSchema.safeParse(await this.getJson('/api/tags', signal));
    if (!parsed.success) {
      throw new LlmError('RUNTIME_UNAVAILABLE', 'Ollama returned an unexpected model list', {
        cause: parsed.error,
      });
    }
    return parsed.data.models
      .filter((model) => !isCloudModel(model))
      .map((model) => ({
        name: model.name,
        digest: model.digest,
        sizeBytes: model.size,
        parameterSize: model.details?.parameter_size ?? null,
        quantization: model.details?.quantization_level ?? null,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  async generate(request: GenerateRequest, signal?: AbortSignal): Promise<GenerateResult> {
    const body = {
      model: request.model,
      messages: request.messages,
      ...(request.responseSchema === undefined ? {} : { format: request.responseSchema }),
      // Structured output is validated as a whole, so partial JSON from a stream is never used.
      stream: false,
      think: false,
      options: {
        temperature: request.temperature,
        num_predict: request.maxOutputTokens,
        num_ctx: request.contextLimit,
      },
    };

    let json: unknown;
    try {
      json = await this.requestJson(
        '/api/chat',
        { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(body) },
        GENERATE_TIMEOUT_MS,
        'MODEL_TIMEOUT',
        signal,
      );
    } catch (error) {
      if (error instanceof LlmError && error.httpStatus === 404) {
        throw new LlmError('MODEL_NOT_FOUND', 'The chosen model is not installed in Ollama', { cause: error });
      }
      throw error;
    }

    const parsed = chatSchema.safeParse(json);
    if (!parsed.success) {
      throw new LlmError('RUNTIME_UNAVAILABLE', 'Ollama returned an unexpected chat response', {
        cause: parsed.error,
      });
    }
    const chat = parsed.data;
    return {
      content: chat.message.content,
      finishReason: chat.done_reason ?? null,
      usage: {
        promptTokens: chat.prompt_eval_count ?? null,
        outputTokens: chat.eval_count ?? null,
        totalDurationMs: chat.total_duration === undefined ? null : Math.round(chat.total_duration / 1e6),
      },
    };
  }

  private getJson(path: string, signal?: AbortSignal): Promise<unknown> {
    return this.requestJson(path, { method: 'GET' }, HEALTH_TIMEOUT_MS, 'RUNTIME_UNAVAILABLE', signal);
  }

  private requestJson(
    path: string,
    init: Omit<FetchInit, 'signal'>,
    timeoutMs: number,
    timeoutCode: ErrorCode,
    callerSignal?: AbortSignal,
  ): Promise<unknown> {
    return this.send(path, init, timeoutMs, timeoutCode, callerSignal, async (response) => {
      if (!response.ok) {
        throw new LlmError('RUNTIME_UNAVAILABLE', `Ollama responded with HTTP ${response.status}`, {
          httpStatus: response.status,
        });
      }
      return response.json() as Promise<unknown>;
    });
  }

  /** Runs one request with a timeout; `read` consumes the response inside the same error mapping. */
  private async send<T>(
    path: string,
    init: Omit<FetchInit, 'signal'>,
    timeoutMs: number,
    timeoutCode: ErrorCode,
    callerSignal: AbortSignal | undefined,
    read: (response: Response) => Promise<T>,
  ): Promise<T> {
    const timeout = new AbortController();
    const timer = setTimeout(() => timeout.abort(), timeoutMs);
    const signal = callerSignal ? AbortSignal.any([callerSignal, timeout.signal]) : timeout.signal;
    try {
      return await read(await this.fetchFn(`${OLLAMA_ENDPOINT}${path}`, { ...init, signal }));
    } catch (error) {
      if (error instanceof LlmError) throw error;
      if (callerSignal?.aborted) throw new LlmError('CANCELLED', 'The request was cancelled', { cause: error });
      if (timeout.signal.aborted) throw new LlmError(timeoutCode, 'Ollama did not answer in time', { cause: error });
      throw new LlmError('RUNTIME_UNAVAILABLE', 'Ollama is not reachable', { cause: error });
    } finally {
      clearTimeout(timer);
    }
  }
}

// Cloud variants are listed by Ollama but run remotely; they are never offered (PROJECT.md §8.1).
function isCloudModel(model: { name: string; remote_host?: string; remote_model?: string }): boolean {
  if (model.remote_host !== undefined || model.remote_model !== undefined) return true;
  const tag = model.name.split(':')[1] ?? '';
  return /(^|-)cloud$/.test(tag);
}
