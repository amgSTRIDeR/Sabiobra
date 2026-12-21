import type { FormField, FormInspection } from '@sabiobra/contracts';
import type { FormAnswer } from '@sabiobra/text-writer';
import { describe, expect, it } from 'vitest';
import { applyAnswers, formQuestions } from './form-answers';
import { type ReviewRow, reviewRows, shownValue } from './form-review';

let next = 0;
function field(overrides: Partial<FormField>): FormField {
  next += 1;
  return {
    id: `f${next}`,
    kind: 'text',
    label: '',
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

function rowsOf(fields: FormField[]): ReviewRow[] {
  const inspection: FormInspection = { origin: 'https://jobs.example.com', fields, truncated: false };
  return reviewRows(inspection, []);
}

const why = field({ kind: 'textarea', label: 'Why do you want to join us?', maxLength: 500 });
const english = field({
  kind: 'radio-group',
  label: 'What is your English proficiency level?',
  options: [
    { value: 'b2', label: 'Upper intermediate' },
    { value: 'c1', label: 'Advanced' },
  ],
});
const gender = field({
  kind: 'combobox',
  label: 'Gender',
  options: [
    { value: 'Man', label: 'Man' },
    { value: 'Decline to answer', label: 'Decline to answer' },
  ],
});
const city = field({ kind: 'combobox', label: 'City' });
const resume = field({ kind: 'text', label: 'Resume', unsupported: 'file', filled: null });
const consent = field({ kind: 'checkbox', label: 'I agree', unsupported: 'consent', filled: null });
const tick = field({ kind: 'checkbox', label: 'Open to contract work' });

describe('formQuestions', () => {
  it('asks about every supported field the form card left empty, with option labels and sensitivity', () => {
    expect(formQuestions(rowsOf([why, english, gender, city, resume, consent]))).toEqual([
      { id: why.id, label: why.label, kind: 'text', options: [], maxLength: 500, sensitive: false },
      {
        id: english.id,
        label: english.label,
        kind: 'choice',
        options: ['Upper intermediate', 'Advanced'],
        maxLength: null,
        sensitive: false,
      },
      { id: gender.id, label: 'Gender', kind: 'choice', options: ['Man', 'Decline to answer'], maxLength: null, sensitive: true },
      { id: city.id, label: 'City', kind: 'text', options: [], maxLength: null, sensitive: false },
    ]);
  });

  it('asks about a single checkbox as a Yes or No choice', () => {
    expect(formQuestions(rowsOf([tick]))).toEqual([
      { id: tick.id, label: tick.label, kind: 'choice', options: ['Yes', 'No'], maxLength: null, sensitive: false },
    ]);
  });
});

const stacks = field({
  kind: 'checkbox-group',
  label: 'Which ecosystems have you used? (Select all that apply)',
  options: [
    { value: 'on', label: 'Node.js' },
    { value: 'on', label: 'Python' },
    { value: 'on', label: 'Java' },
  ],
});

describe('select-all questions', () => {
  it('asks about a checkbox group as several choices', () => {
    expect(formQuestions(rowsOf([stacks]))).toEqual([
      {
        id: stacks.id,
        label: stacks.label,
        kind: 'choices',
        options: ['Node.js', 'Python', 'Java'],
        maxLength: null,
        sensitive: false,
      },
    ]);
  });

  it('writes the positions of the chosen options and shows their names', () => {
    const [row] = applyAnswers(rowsOf([stacks]), [{ questionId: stacks.id, answer: 'Node.js\nJava', guess: true, facts: [] }]);

    expect(row).toMatchObject({ group: 'ready', value: '[0,2]', selected: true, guess: true });
    expect(shownValue(row as ReviewRow)).toBe('Node.js, Java');
  });
});

describe('applyAnswers', () => {
  const answer = (questionId: string, value: string | null, guess = true): FormAnswer => ({
    questionId,
    answer: value,
    guess,
    facts: [],
  });

  it('puts an answer in Ready, ticked and marked as a guess, with the option value to write', () => {
    const rows = applyAnswers(rowsOf([why, english]), [
      answer(why.id, 'Your product fits my work.', false),
      answer(english.id, 'Advanced'),
    ]);

    expect(
      rows.map(({ group, value, proposed, selected, guess, reason }) => ({ group, value, proposed, selected, guess, reason })),
    ).toEqual([
      {
        group: 'ready',
        value: 'Your product fits my work.',
        proposed: 'Your product fits my work.',
        selected: true,
        guess: false,
        reason: null,
      },
      { group: 'ready', value: 'c1', proposed: 'c1', selected: true, guess: true, reason: null },
    ]);
  });

  it('names the saved field an answer comes from', () => {
    const [row] = applyAnswers(rowsOf([why]), [{ ...answer(why.id, 'Sala Norte', false), savedField: 'Gallery' }]);
    expect(row).toMatchObject({ group: 'ready', value: 'Sala Norte', selected: true, guess: false, savedField: 'Gallery' });
    const [plain] = applyAnswers(rowsOf([why]), [answer(why.id, 'Your product fits my work.', false)]);
    expect(plain?.savedField).toBeNull();
  });

  it('puts the answer to a sensitive question under Check before filling, never ticked', () => {
    const [row] = applyAnswers(rowsOf([gender]), [answer(gender.id, 'Decline to answer', false)]);

    expect(row).toMatchObject({ group: 'check', value: 'Decline to answer', selected: false });
  });

  it('writes checked for Yes on a checkbox and leaves No unwritten', () => {
    const [yes] = applyAnswers(rowsOf([tick]), [answer(tick.id, 'Yes')]);
    const [no] = applyAnswers(rowsOf([tick]), [answer(tick.id, 'No')]);

    expect(yes).toMatchObject({ group: 'ready', value: 'checked', selected: true });
    expect(no).toMatchObject({ group: 'yours', value: '' });
  });

  it('leaves to the user a field without an answer, and a field already filled by the card', () => {
    const rows = rowsOf([why, resume]);
    expect(applyAnswers(rows, [answer(why.id, null), answer(resume.id, 'x')])).toEqual(rows);
  });
});
