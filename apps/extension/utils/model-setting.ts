import { z } from '@sabiobra/contracts/zod';

export interface SettingsStorage {
  get(key: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
}

const MODEL_KEY = 'settings.model';

const modelNameSchema = z.string().min(1);

export async function loadSelectedModel(storage: SettingsStorage): Promise<string | null> {
  const stored = await storage.get(MODEL_KEY);
  // A corrupted value is safe to drop: the user only has to choose the model again.
  const parsed = modelNameSchema.safeParse(stored[MODEL_KEY]);
  return parsed.success ? parsed.data : null;
}

export async function saveSelectedModel(storage: SettingsStorage, model: string): Promise<void> {
  await storage.set({ [MODEL_KEY]: modelNameSchema.parse(model) });
}
