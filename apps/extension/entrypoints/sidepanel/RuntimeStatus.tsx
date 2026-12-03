import { useCallback, useEffect, useState } from 'react';
import type { ModelInfo, ProviderHealth } from '@sabiobra/contracts';
import { LlmError } from '@sabiobra/llm';
import { originRejectedMessage } from '@/utils/analysis-failure';
import { loadSelectedModel, saveSelectedModel } from '@/utils/model-setting';
import { ollama as provider } from '@/utils/ollama';

type RuntimeState =
  | { status: 'checking' }
  | { status: Exclude<ProviderHealth['status'], 'available'> }
  | { status: 'ready'; version: string; models: ModelInfo[] };

// The recommended model for the 16 GB reference machine (PROJECT.md §8.2).
const RECOMMENDED_PULL = 'ollama pull qwen3:8b';

/** `onModelReady` receives the chosen model while Ollama is reachable and the model installed, otherwise null. */
export function RuntimeStatus({ onModelReady }: { onModelReady: (model: string | null) => void }) {
  const [runtime, setRuntime] = useState<RuntimeState>({ status: 'checking' });
  const [selected, setSelected] = useState<string | null>(null);

  const readyModel =
    runtime.status === 'ready' && selected !== null && runtime.models.some((model) => model.name === selected)
      ? selected
      : null;
  useEffect(() => onModelReady(readyModel), [readyModel, onModelReady]);

  const check = useCallback(async (signal: AbortSignal) => {
    setRuntime({ status: 'checking' });
    try {
      const health = await provider.health(signal);
      if (health.status !== 'available') {
        setRuntime({ status: health.status });
        return;
      }
      const [models, saved] = await Promise.all([
        provider.listModels(signal),
        loadSelectedModel(browser.storage.local),
      ]);
      setRuntime({ status: 'ready', version: health.version, models });
      setSelected(saved);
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

  const choose = async (model: string) => {
    await saveSelectedModel(browser.storage.local, model);
    setSelected(model);
  };

  const retry = () => void check(new AbortController().signal);

  return (
    <section aria-label="Local model">
      {runtime.status === 'checking' && <p role="status">Ollama: checking…</p>}

      {runtime.status === 'unavailable' && (
        <div role="alert">
          <p>Ollama is not reachable at 127.0.0.1:11434.</p>
          <p>Install and start Ollama on this computer, then retry.</p>
          <button type="button" onClick={retry}>Retry</button>
        </div>
      )}

      {runtime.status === 'origin-rejected' && (
        <div role="alert">
          <p>{originRejectedMessage(browser.runtime.id)}</p>
          <button type="button" onClick={retry}>Retry</button>
        </div>
      )}

      {runtime.status === 'ready' && (
        <ModelPicker
          version={runtime.version}
          models={runtime.models}
          selected={selected}
          onChoose={choose}
          onRetry={retry}
        />
      )}
    </section>
  );
}

function ModelPicker(props: {
  version: string;
  models: ModelInfo[];
  selected: string | null;
  onChoose: (model: string) => void;
  onRetry: () => void;
}) {
  const { version, models, selected, onChoose, onRetry } = props;
  const selectedInstalled = selected !== null && models.some((model) => model.name === selected);

  if (models.length === 0) {
    return (
      <div role="alert">
        <p>Ollama {version} is running, but no local model is installed.</p>
        <p>
          Install one in a terminal, then retry: <code>{RECOMMENDED_PULL}</code>
        </p>
        <button type="button" onClick={onRetry}>Retry</button>
      </div>
    );
  }

  return (
    <div>
      <p role="status">Ollama {version} · {models.length} local model(s)</p>
      <label>
        Model{' '}
        <select value={selectedInstalled ? selected : ''} onChange={(event) => onChoose(event.target.value)}>
          <option value="" disabled>
            Choose a model…
          </option>
          {models.map((model) => (
            <option key={model.digest} value={model.name}>
              {model.name}
              {model.parameterSize && ` · ${model.parameterSize}`}
              {model.quantization && ` · ${model.quantization}`}
            </option>
          ))}
        </select>
      </label>
      {selected !== null && !selectedInstalled && (
        <p role="alert">The previously chosen model “{selected}” is no longer installed. Choose another one.</p>
      )}
    </div>
  );
}
