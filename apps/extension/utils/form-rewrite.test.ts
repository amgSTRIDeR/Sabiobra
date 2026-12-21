import { EMPTY_USER_CONTEXT, type FormField, type FormInspection, type UserContext } from '@sabiobra/contracts';
import { describe, expect, it } from 'vitest';
import { applyAnswers } from './form-answers';
import { addToBackground, canRewrite, restorePrevious, rewriteRow } from './form-rewrite';
import { type ReviewRow, reviewRows } from './form-review';
import type { SettingsStorage } from './model-setting';
import { loadUserContext, saveUserContext } from './user-context';

let next = 0;
function field(overrides: Partial<FormField>): FormField {
  next += 1;
  return {
    id: `f${next}`,
    kind: 'textarea',
    label: 'Describe a recent project.',
    name: '',
    autocomplete: '',
    placeholder: '',
    required: false,
    maxLength: null,
    options: [],
    filled: false,
    unsupported: null,
    ...overrides,
  };
}

function rowOf(target: FormField, answer: string | null = 'I built the checkout.'): ReviewRow {
  const inspection: FormInspection = { origin: 'https://jobs.example.com', fields: [target], truncated: false };
  const rows = reviewRows(inspection, []);
  return applyAnswers(rows, answer === null ? [] : [{ questionId: target.id, answer, guess: true, facts: [] }])[0] as ReviewRow;
}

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

describe('canRewrite', () => {
  it('allows a free-text field, answered or left to the user, and nothing else', () => {
    expect(canRewrite(rowOf(field({})))).toBe(true);
    expect(canRewrite(rowOf(field({ kind: 'text', label: 'Which team member referred you?' }), null))).toBe(true);
    expect(canRewrite(rowOf(field({ kind: 'select', options: [{ value: 'a', label: 'A' }] }), null))).toBe(false);
    expect(canRewrite(rowOf(field({ kind: 'text', unsupported: 'file', filled: null }), null))).toBe(false);
    expect(canRewrite(rowOf(field({ kind: 'email', label: 'Email' }), null))).toBe(false);
  });
});

describe('rewriteRow and restorePrevious', () => {
  it('puts the new answer in, ticked and no longer a guess, and keeps the last text to bring back', () => {
    const row = rowOf(field({}));
    const rewritten = rewriteRow(row, 'I built the checkout and moved it to Angular 21.');

    expect(rewritten).toMatchObject({
      group: 'ready',
      value: 'I built the checkout and moved it to Angular 21.',
      proposed: 'I built the checkout and moved it to Angular 21.',
      selected: true,
      guess: false,
      previous: 'I built the checkout.',
    });
    expect(restorePrevious(rewritten)).toMatchObject({ value: 'I built the checkout.', previous: null, selected: true });
  });

  it('no longer names the saved field once the answer is rewritten', () => {
    const row = { ...rowOf(field({})), savedField: 'Gallery' };
    expect(rewriteRow(row, 'Sala Norte, since 2024.').savedField).toBeNull();
  });

  it('gives an answer to a field left to the user, and puts a question about the person under Check before filling', () => {
    expect(rewriteRow(rowOf(field({ kind: 'text', label: 'Which team member referred you?' }), null), 'Sam Lee')).toMatchObject({
      group: 'ready',
      reason: null,
      selected: true,
      previous: '',
    });
    expect(rewriteRow(rowOf(field({ kind: 'text', label: 'Military status' }), null), 'Not applicable')).toMatchObject({
      group: 'check',
      selected: false,
    });
  });
});

describe('addToBackground', () => {
  const context: UserContext = { ...EMPTY_USER_CONTEXT, aboutMe: 'Six years of frontend.' };

  it('adds the fact as a new line of Background', async () => {
    const storage = memoryStorage();
    await saveUserContext(storage, context);

    await addToBackground(storage, 'Moved the app from Angular 20 to 21.');

    await expect(loadUserContext(storage)).resolves.toEqual({
      status: 'loaded',
      context: { ...context, aboutMe: 'Six years of frontend.\nMoved the app from Angular 20 to 21.' },
    });
  });

  it('adds nothing when Background already has the line', async () => {
    const storage = memoryStorage();
    await saveUserContext(storage, context);

    await addToBackground(storage, '  Six years of frontend. ');

    await expect(loadUserContext(storage)).resolves.toEqual({ status: 'loaded', context });
  });

  it('refuses when Background is full or cannot be read, and changes nothing', async () => {
    const full = memoryStorage();
    await saveUserContext(full, { ...context, aboutMe: 'x'.repeat(3_990) });
    await expect(addToBackground(full, 'Moved the app from Angular 20 to 21.')).rejects.toThrow('Background is full');

    const unreadable = memoryStorage({ 'user.context': 42 });
    await expect(addToBackground(unreadable, 'A fact.')).rejects.toThrow('could not be read');
    expect(unreadable.data['user.context']).toBe(42);
  });
});
