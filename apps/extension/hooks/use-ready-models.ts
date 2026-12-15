import type { ProviderSettings } from '@sabiobra/contracts';
import { loadModel, MODELS_KEY, stepModels, type ActionModels } from '@/utils/model-setting';
import { loadProviderSettings, PROVIDERS_KEY } from '@/utils/provider-setting';
import { useStored } from './use-stored';

export interface ReadyModels {
  models: ActionModels;
  providers: ProviderSettings;
}

async function loadReady(): Promise<ReadyModels | null> {
  const [model, providers] = await Promise.all([loadModel(browser.storage.local), loadProviderSettings(browser.storage.local)]);
  return model !== null && providers.anthropic !== undefined ? { models: stepModels(model), providers } : null;
}

/** The models of every step once a key and a model are saved in Options; null until then, undefined while reading. */
export function useReadyModels(): ReadyModels | null | undefined {
  return useStored([MODELS_KEY, PROVIDERS_KEY], loadReady);
}
