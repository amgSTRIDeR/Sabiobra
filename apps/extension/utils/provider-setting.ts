import { providerSettingsSchema, type ProviderSettings } from '@sabiobra/contracts';
import type { SettingsStorage } from './model-setting';

// Keys live only in chrome.storage.local of the extension; never logged or exported (ADR 0002).
export const PROVIDERS_KEY = 'settings.providers';

export async function loadProviderSettings(storage: SettingsStorage): Promise<ProviderSettings> {
  const stored = await storage.get(PROVIDERS_KEY);
  // A corrupted value is dropped: the user enters the keys again rather than calling a guessed host.
  const parsed = providerSettingsSchema.safeParse(stored[PROVIDERS_KEY] ?? {});
  return parsed.success ? parsed.data : {};
}

export async function saveProviderSettings(storage: SettingsStorage, settings: ProviderSettings): Promise<void> {
  await storage.set({ [PROVIDERS_KEY]: providerSettingsSchema.parse(settings) });
}

/** The exact host permission for a provider URL; never a wildcard host (PROJECT.md §12.1). */
export function originPattern(url: string): string {
  return `${new URL(url).origin}/*`;
}
