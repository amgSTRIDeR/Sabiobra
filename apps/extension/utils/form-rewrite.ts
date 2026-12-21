import type { FormQuestion } from '@sabiobra/text-writer';
import { isSensitiveQuestion } from './form-plan';
import { fieldName, type ReviewRow } from './form-review';
import type { SettingsStorage } from './model-setting';
import { loadUserContext, saveUserContext } from './user-context';

/** The longest Background may be (`userContextSchema`). */
const MAX_BACKGROUND_LENGTH = 4_000;

/**
 * A free-text answer the user may rewrite from a note (ADR 0010): one the model wrote, the user typed,
 * or that was left to them; never a value of the form card or a choice.
 */
export function canRewrite(row: ReviewRow): boolean {
  const { field } = row;
  return (field.kind === 'text' || field.kind === 'textarea') && field.unsupported === null && row.key === null;
}

/**
 * Puts the rewritten answer in: the user asked for it, so it is no guess and is ticked, except an
 * answer about the person, which waits under Check before filling. The last text stays for "Use previous".
 */
export function rewriteRow(row: ReviewRow, answer: string): ReviewRow {
  const sensitive = isSensitiveQuestion(row.field);
  const group = row.field.filled ? 'filled' : sensitive ? 'check' : 'ready';
  return {
    ...row,
    group,
    value: answer,
    proposed: answer,
    selected: group === 'ready' || (group === 'filled' && row.selected),
    reason: null,
    guess: false,
    savedField: null,
    previous: row.value,
  };
}

/** "Use previous": the text before the last rewrite; an empty one unticks the field. */
export function restorePrevious(row: ReviewRow): ReviewRow {
  if (row.previous === null) return row;
  const value = row.previous;
  return { ...row, value, proposed: value, previous: null, selected: value.trim() === '' ? false : row.selected };
}

/** "Also add to background": the fact of the note as a new line of Background, once. */
export async function addToBackground(storage: SettingsStorage, fact: string): Promise<void> {
  const loaded = await loadUserContext(storage);
  if (loaded.status !== 'loaded') throw new Error('Your background could not be read. Open it in Profile to fix it.');
  const line = fact.trim();
  const lines = loaded.context.aboutMe.split('\n').map((each) => each.trim());
  if (line === '' || lines.includes(line)) return;
  const aboutMe = loaded.context.aboutMe.trimEnd() === '' ? line : `${loaded.context.aboutMe.trimEnd()}\n${line}`;
  if (aboutMe.length > MAX_BACKGROUND_LENGTH) throw new Error('Background is full: shorten it in Profile to add this fact.');
  await saveUserContext(storage, { ...loaded.context, aboutMe });
}

/** The question of a row, for the rewrite request. */
export function rewriteQuestion(row: ReviewRow): FormQuestion {
  const { field } = row;
  return {
    id: field.id,
    label: fieldName(field),
    kind: 'text',
    options: [],
    maxLength: field.maxLength,
    sensitive: isSensitiveQuestion(field),
  };
}
