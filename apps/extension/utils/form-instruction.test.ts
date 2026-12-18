import { DEFAULT_FORM_INSTRUCTION } from '@sabiobra/text-writer';
import { describe, expect, it } from 'vitest';
import { loadFormInstruction, saveFormInstruction } from './form-instruction';
import type { SettingsStorage } from './model-setting';

function memoryStorage(initial: Record<string, unknown> = {}): SettingsStorage & { data: Record<string, unknown> } {
  const data = { ...initial };
  return {
    data,
    get: async (keys) => Object.fromEntries((Array.isArray(keys) ? keys : [keys]).map((key) => [key, data[key]])),
    set: async (items) => {
      Object.assign(data, items);
    },
  };
}

describe('instruction for forms', () => {
  it('starts with the default when nothing was saved', async () => {
    await expect(loadFormInstruction(memoryStorage())).resolves.toBe(DEFAULT_FORM_INSTRUCTION);
  });

  it("round-trips the user's own text under its own key", async () => {
    const storage = memoryStorage();

    await saveFormInstruction(storage, '  Answer in one sentence.  ');

    await expect(loadFormInstruction(storage)).resolves.toBe('Answer in one sentence.');
    expect(storage.data).toEqual({ 'user.formInstruction': { version: 1, text: 'Answer in one sentence.' } });
  });

  it('goes back to the default when the user empties it', async () => {
    const storage = memoryStorage();

    await saveFormInstruction(storage, '   ');

    await expect(loadFormInstruction(storage)).resolves.toBe(DEFAULT_FORM_INSTRUCTION);
  });

  it('refuses a text longer than an instruction may be', async () => {
    await expect(saveFormInstruction(memoryStorage(), 'x'.repeat(8_001))).rejects.toThrow();
  });

  it('falls back to the default for a value it cannot read', async () => {
    await expect(loadFormInstruction(memoryStorage({ 'user.formInstruction': 42 }))).resolves.toBe(DEFAULT_FORM_INSTRUCTION);
  });
});
