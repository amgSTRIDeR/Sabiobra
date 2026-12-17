import type { ProviderSettings } from '@sabiobra/contracts';
import { loadModel, MODELS_KEY, type ActionModels } from '@/utils/model-setting';
import { loadProviderSettings, PROVIDERS_KEY } from '@/utils/provider-setting';
import { setupStatus, type SetupStatus } from '@/utils/setup-status';
import { useStored } from './use-stored';

export interface ReadyModels {
  models: ActionModels;
  providers: ProviderSettings;
}

async function load(): Promise<SetupStatus> {
  const [model, providers] = await Promise.all([loadModel(browser.storage.local), loadProviderSettings(browser.storage.local)]);
  return setupStatus(model, providers);
}

/** Whether skills can run with the key and model saved in the settings; undefined while reading. */
export function useSetupStatus(): SetupStatus | undefined {
  return useStored([MODELS_KEY, PROVIDERS_KEY], load);
}
