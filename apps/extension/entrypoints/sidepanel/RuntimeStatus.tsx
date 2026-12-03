import { useCallback, useEffect, useState } from 'react';
import type { ModelInfo, ProviderHealth } from '@sabiobra/contracts';
import { LlmError } from '@sabiobra/llm';
import { originRejectedMessage } from '@/utils/analysis-failure';
import { ollama as provider } from '@/utils/providers';

type RuntimeState =
  | { status: 'checking' }
  | { status: Exclude<ProviderHealth['status'], 'available'> }
  | { status: 'ready'; version: string; models: ModelInfo[] };

// The recommended model for the 16 GB reference machine (PROJECT.md §8.2).
const RECOMMENDED_PULL = 'ollama pull qwen3:8b';

/**
 * Ollama status. `onLocalModels` receives the installed models while Ollama is reachable, otherwise
 * null; actions on cloud models work without Ollama.
 */
export function RuntimeStatus({ onLocalModels }: { onLocalModels: (models: ModelInfo[] | null) => void }) {
  const [runtime, setRuntime] = useState<RuntimeState>({ status: 'checking' });

  useEffect(() => onLocalModels(runtime.status === 'ready' ? runtime.models : null), [runtime, onLocalModels]);

  const check = useCallback(async (signal: AbortSignal) => {
    setRuntime({ status: 'checking' });
    try {
      const health = await provider.health(signal);
      if (health.status !== 'available') {
        setRuntime({ status: health.status });
        return;
      }
      setRuntime({ status: 'ready', version: health.version, models: await provider.listModels(signal) });
    } catch (error) {
      if (error instanceof LlmError && error.code === 'CANCELLED') return;
      if (!(error instanceof LlmError)) throw error;
      console.error(error);
      setRuntime({ status: 'unavailable' });
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void check(controller.signal);
    // Closing the panel cancels the running request (PROJECT.md §4).
    return () => controller.abort();
  }, [check]);

  const retry = () => void check(new AbortController().signal);

  return (
    <section aria-label="Local runtime">
      {runtime.status === 'checking' && <p role="status">Ollama: checking…</p>}

      {runtime.status === 'unavailable' && (
        <div role="alert">
          <p>Ollama is not reachable at 127.0.0.1:11434. Local models are unavailable.</p>
          <p>Install and start Ollama on this computer, then retry, or choose cloud models below.</p>
          <button type="button" onClick={retry}>Retry</button>
        </div>
      )}

      {runtime.status === 'origin-rejected' && (
        <div role="alert">
          <p>{originRejectedMessage(browser.runtime.id)}</p>
          <button type="button" onClick={retry}>Retry</button>
        </div>
      )}

      {runtime.status === 'ready' &&
        (runtime.models.length === 0 ? (
          <div role="alert">
            <p>Ollama {runtime.version} is running, but no local model is installed.</p>
            <p>
              Install one in a terminal, then retry: <code>{RECOMMENDED_PULL}</code>
            </p>
            <button type="button" onClick={retry}>Retry</button>
          </div>
        ) : (
          <p role="status">
            Ollama {runtime.version} · {runtime.models.length} local model(s)
          </p>
        ))}
    </section>
  );
}
