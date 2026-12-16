import type { ModelChoice, ProviderSettings } from '@sabiobra/contracts';
import { stepModels, type ActionModels } from './model-setting';

export type SetupStatus = { ready: true; models: ActionModels; providers: ProviderSettings } | { ready: false; message: string };

/** Whether skills can run, and otherwise exactly what is missing, for the side panel. */
export function setupStatus(model: ModelChoice | null, providers: ProviderSettings): SetupStatus {
  const key = providers.anthropic !== undefined;
  if (key && model !== null) return { ready: true, models: stepModels(model), providers };
  const missing = [!key && 'add your Claude API key', model === null && 'choose a model'].filter(Boolean).join(' and ');
  return { ready: false, message: `${missing[0]?.toUpperCase()}${missing.slice(1)} in settings to run skills.` };
}
