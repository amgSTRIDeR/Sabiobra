import { modelChoiceSchema, type Effort, type ModelChoice } from '@sabiobra/contracts';
import { z } from '@sabiobra/contracts/zod';

export interface SettingsStorage {
  get(keys: string | string[]): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
}

/** Prompt IDs of the steps a skill runs. */
export const ACTIONS = [
  'job-analyzer.extract',
  'job-analyzer.match',
  'job-analyzer.criteria',
  'cv-builder.tailor',
  'text-writer.write',
  'text-writer.letter',
  'text-writer.form',
  'text-writer.background',
] as const;
export type ActionId = (typeof ACTIONS)[number];

export type ActionModels = Record<ActionId, ModelChoice>;

// Low effort where an eval shows it holds quality (ADR 0002: extraction on claude-haiku-5-5), and for
// the criteria check, a short yes/no/unclear judgement per criterion. Matching keeps the model's
// default until it has an eval.
const STEP_EFFORT: Record<ActionId, Effort | undefined> = {
  'job-analyzer.extract': 'low',
  'job-analyzer.match': undefined,
  'job-analyzer.criteria': 'low',
  // The model's default, the effort of the tailoring eval (2026-12-16).
  'cv-builder.tailor': undefined,
  // The model's default until the text eval shows that a lower effort holds.
  'text-writer.write': undefined,
  // The model's default until the letter eval shows that a lower effort holds.
  'text-writer.letter': undefined,
  // The model's default until a form eval shows that a lower effort holds.
  'text-writer.form': undefined,
  // Tidying Background and reading facts from a document: the model's default until the background eval shows that a lower effort holds.
  'text-writer.background': undefined,
};

export const MODELS_KEY = 'settings.models';

/** The user's one model (ADR 0004): a Claude model; effort is set per step by code. */
const claudeModelSchema = z.strictObject({ provider: z.literal('anthropic'), model: modelChoiceSchema.shape.model });

const storedSchema = z.strictObject({ version: z.literal(2), model: claudeModelSchema.nullable() });

// Per-step choices of ADR 0002, possibly with local models.
const perStepSchema = z.strictObject({
  version: z.literal(1),
  default: z.unknown(),
  actions: z.record(z.string(), z.unknown()),
});

export async function loadModel(storage: SettingsStorage): Promise<ModelChoice | null> {
  const stored = (await storage.get(MODELS_KEY))[MODELS_KEY];
  const current = storedSchema.safeParse(stored);
  if (current.success) return current.data.model;
  // A corrupted value is safe to drop: the user only has to choose the model again.
  const perStep = perStepSchema.safeParse(stored);
  if (!perStep.success) return null;
  for (const choice of [perStep.data.default, ...ACTIONS.map((action) => perStep.data.actions[action])]) {
    const claude = claudeModelSchema.safeParse(withoutEffort(choice));
    if (claude.success) return claude.data;
  }
  return null;
}

export async function saveModel(storage: SettingsStorage, choice: ModelChoice): Promise<void> {
  await storage.set({ [MODELS_KEY]: storedSchema.parse({ version: 2, model: choice }) });
}

/** The model of every step: the one model with the step's effort. */
export function stepModels(choice: ModelChoice): ActionModels {
  const models: Partial<ActionModels> = {};
  for (const action of ACTIONS) {
    const effort = STEP_EFFORT[action];
    models[action] = { provider: choice.provider, model: choice.model, ...(effort === undefined ? {} : { effort }) };
  }
  return models as ActionModels;
}

function withoutEffort(choice: unknown): unknown {
  if (typeof choice !== 'object' || choice === null) return choice;
  const { effort: _effort, ...rest } = choice as Record<string, unknown>;
  return rest;
}
