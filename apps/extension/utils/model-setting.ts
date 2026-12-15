import { modelChoiceSchema, type ModelChoice } from '@sabiobra/contracts';
import { z } from '@sabiobra/contracts/zod';

export interface SettingsStorage {
  get(keys: string | string[]): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
}

/** Prompt IDs of Job Analyzer; each can run on its own model (PROJECT.md §8.3). */
export const ACTIONS = ['job-analyzer.extract', 'job-analyzer.match', 'job-analyzer.criteria'] as const;
export type ActionId = (typeof ACTIONS)[number];

export const ACTION_LABELS: Record<ActionId, string> = {
  'job-analyzer.extract': 'Reading the job',
  'job-analyzer.match': 'Matching About me',
  'job-analyzer.criteria': 'Eligibility and criteria',
};

export interface ModelSettings {
  /** Used by every action without its own choice. */
  default: ModelChoice | null;
  actions: Partial<Record<ActionId, ModelChoice>>;
}

export type ActionModels = Record<ActionId, ModelChoice>;

export const EMPTY_MODEL_SETTINGS: ModelSettings = { default: null, actions: {} };

const MODELS_KEY = 'settings.models';
// The single local model stored before ADR 0002.
const LEGACY_MODEL_KEY = 'settings.model';

const storedSchema = z.strictObject({
  version: z.literal(1),
  default: modelChoiceSchema.nullable(),
  actions: z.partialRecord(z.enum(ACTIONS), modelChoiceSchema),
});

export async function loadModelSettings(storage: SettingsStorage): Promise<ModelSettings> {
  const stored = await storage.get([MODELS_KEY, LEGACY_MODEL_KEY]);
  if (stored[MODELS_KEY] !== undefined) {
    // A corrupted value is safe to drop: the user only has to choose the models again.
    const parsed = storedSchema.safeParse(stored[MODELS_KEY]);
    return parsed.success ? { default: parsed.data.default, actions: parsed.data.actions } : EMPTY_MODEL_SETTINGS;
  }
  const legacy = z.string().min(1).safeParse(stored[LEGACY_MODEL_KEY]);
  return legacy.success ? { default: { provider: 'ollama', model: legacy.data }, actions: {} } : EMPTY_MODEL_SETTINGS;
}

export async function saveModelSettings(storage: SettingsStorage, settings: ModelSettings): Promise<void> {
  await storage.set({ [MODELS_KEY]: storedSchema.parse({ version: 1, ...settings }) });
}

/** The model of every action, or null while any action has none. */
export function resolveModels(settings: ModelSettings): ActionModels | null {
  const resolved: Partial<ActionModels> = {};
  for (const action of ACTIONS) {
    const choice = settings.actions[action] ?? settings.default;
    if (choice === null) return null;
    resolved[action] = choice;
  }
  return resolved as ActionModels;
}

// Low effort where an eval shows it holds quality (ADR 0002: extraction on claude-haiku-5-5), and for
// the criteria check, a short yes/no/unclear judgement per criterion. Matching keeps the provider's
// default until it has an eval.
const LOW_EFFORT_ROWS = new Set<ActionId | 'default'>(['job-analyzer.extract', 'job-analyzer.criteria']);

/** The choice a row starts with when the user picks a provider; the model name is still to be entered. */
export function newChoice(row: ActionId | 'default', provider: ModelChoice['provider']): ModelChoice {
  return provider !== 'ollama' && LOW_EFFORT_ROWS.has(row) ? { provider, model: '', effort: 'low' } : { provider, model: '' };
}
