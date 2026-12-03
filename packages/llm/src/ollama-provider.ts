import type { ErrorCode } from '@sabiobra/contracts';
import { z } from '@sabiobra/contracts/zod';

/** The only endpoint accepted (PROJECT.md §8.1); deliberately not configurable. */
export const OLLAMA_ENDPOINT = 'http://127.0.0.1:11434';

const REQUEST_TIMEOUT_MS = 5_000;

export type FetchFn = (url: string, init: { method: 'GET'; signal: AbortSignal }) => Promise<Response>;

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

export class LlmError extends Error {
  override readonly name = 'LlmError';

  constructor(
    readonly code: ErrorCode,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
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

class HttpStatusError extends LlmError {
  constructor(readonly status: number) {
    super('RUNTIME_UNAVAILABLE', `Ollama responded with HTTP ${status}`);
  }
}

export class OllamaProvider {
  readonly id = 'ollama';

  constructor(private readonly fetchFn: FetchFn) {}

  async health(signal?: AbortSignal): Promise<ProviderHealth> {
    try {
      const { version } = versionSchema.parse(await this.getJson('/api/version', signal));
      return { status: 'available', version };
    } catch (error) {
      if (error instanceof HttpStatusError && error.status === 403) return { status: 'origin-rejected' };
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

  private async getJson(path: string, callerSignal?: AbortSignal): Promise<unknown> {
    const timeout = new AbortController();
    const timer = setTimeout(() => timeout.abort(), REQUEST_TIMEOUT_MS);
    const signal = callerSignal ? AbortSignal.any([callerSignal, timeout.signal]) : timeout.signal;
    try {
      const response = await this.fetchFn(`${OLLAMA_ENDPOINT}${path}`, { method: 'GET', signal });
      if (!response.ok) throw new HttpStatusError(response.status);
      return await response.json();
    } catch (error) {
      if (error instanceof LlmError) throw error;
      if (callerSignal?.aborted) throw new LlmError('CANCELLED', 'The request was cancelled', { cause: error });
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
