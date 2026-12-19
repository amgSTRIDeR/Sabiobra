import type { FormField, FormInspection } from '@sabiobra/contracts';
import { describe, expect, it } from 'vitest';
import type { FieldPlan } from './form-plan';
import { editRow, fieldName, groupRows, isEdited, reviewRows, rowsToWrites, selectRow, shownValue } from './form-review';

let next = 0;
function field(overrides: Partial<FormField> = {}): FormField {
  next += 1;
  return {
    id: `f${next}`,
    kind: 'text',
    label: `Field ${next}`,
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

function plan(target: FormField, overrides: Partial<FieldPlan> = {}): FieldPlan {
  return {
    fieldId: target.id,
    key: 'email',
    value: 'jordan@example.com',
    status: 'ready',
    sensitive: false,
    selected: true,
    ...overrides,
  };
}

const inspection = (fields: FormField[]): FormInspection => ({ origin: 'https://jobs.example.com', fields, truncated: false });

function rowsOf(pairs: Array<[FormField, Partial<FieldPlan>]>) {
  return reviewRows(
    inspection(pairs.map(([each]) => each)),
    pairs.map(([each, overrides]) => plan(each, overrides)),
  );
}

describe('reviewRows', () => {
  it('sorts fields into Ready, Check before filling, Already filled and For you', () => {
    const ready = field();
    const check = field({ label: 'Notice period' });
    const filled = field({ filled: true });
    const question = field({ kind: 'textarea', label: 'Why us?' });
    const rows = rowsOf([
      [ready, {}],
      [check, { key: 'noticePeriod', value: '1 month', sensitive: true, selected: false }],
      [filled, { selected: false }],
      [question, { key: null, value: null, status: 'needs_input', selected: false }],
    ]);

    expect(rows.map((row) => [row.group, row.selected, row.value])).toEqual([
      ['ready', true, 'jordan@example.com'],
      ['check', false, '1 month'],
      ['filled', false, 'jordan@example.com'],
      ['yours', false, ''],
    ]);
  });

  it('says why a field is left to the user', () => {
    const rows = rowsOf([
      [field({ unsupported: 'file', filled: null }), { key: null, value: null, status: 'unsupported', selected: false }],
      [field({ unsupported: 'sensitive', filled: null }), { key: null, value: null, status: 'unsupported', selected: false }],
      [field({ unsupported: 'widget', filled: null }), { key: null, value: null, status: 'unsupported', selected: false }],
      [field({ unsupported: 'consent', filled: null }), { key: null, value: null, status: 'unsupported', selected: false }],
      [field({ unsupported: 'hidden', filled: null }), { key: null, value: null, status: 'unsupported', selected: false }],
      [field({ kind: 'textarea' }), { key: null, value: null, status: 'needs_input', selected: false }],
      [field({ label: 'Anything else?' }), { key: null, value: null, status: 'needs_input', selected: false }],
      [field({ label: 'Nickname' }), { key: null, value: null, status: 'needs_input', selected: false }],
      [field({ label: 'Phone' }), { key: 'phone', value: null, status: 'needs_input', selected: false }],
    ]);

    expect(rows.map((row) => row.reason)).toEqual([
      'Attach the file yourself',
      'Not filled by the app: fill it on the page',
      'Needs clicks on the page: fill it there',
      'Your consent: tick it yourself',
      'Hidden on the page: likely a trap for bots, left empty',
      'A question: answer it on the page',
      'A question: answer it on the page',
      'Not matched to your form card',
      'Your form card has nothing that fits',
    ]);
    expect(rows.every((row) => row.group === 'yours')).toBe(true);
  });

  it('keeps the order of the form within each group', () => {
    const [a, b, c] = [field(), field({ filled: true }), field()];
    const groups = groupRows(
      rowsOf([
        [a, {}],
        [b, { selected: false }],
        [c, {}],
      ]),
    );

    expect(groups.ready.map((row) => row.field.id)).toEqual([a.id, c.id]);
    expect(groups.filled.map((row) => row.field.id)).toEqual([b.id]);
    expect(groups.check).toEqual([]);
    expect(groups.yours).toEqual([]);
  });
});

describe('editing', () => {
  it('marks a value the user changed, and not one changed back', () => {
    const [row] = rowsOf([[field(), {}]]);
    if (!row) throw new Error('no row');

    const changed = editRow(row, 'jordan.rivera@example.com');
    expect(changed).toMatchObject({ value: 'jordan.rivera@example.com', selected: true });
    expect(isEdited(changed)).toBe(true);
    expect(isEdited(editRow(changed, 'jordan@example.com'))).toBe(false);
  });

  it('unticks a field emptied by the user and does not let it be ticked while empty', () => {
    const [row] = rowsOf([[field(), {}]]);
    if (!row) throw new Error('no row');

    const empty = editRow(row, '  ');
    expect(empty.selected).toBe(false);
    expect(selectRow(empty, true).selected).toBe(false);
    expect(selectRow(editRow(empty, 'x@example.com'), true).selected).toBe(true);
  });

  it('never ticks a field left to the user', () => {
    const [row] = rowsOf([[field({ kind: 'textarea' }), { key: null, value: null, status: 'needs_input', selected: false }]]);
    if (!row) throw new Error('no row');

    expect(selectRow(row, true).selected).toBe(false);
  });
});

describe('rowsToWrites', () => {
  it('writes ticked fields only, with their edited values, replacing a value only where one was there', () => {
    const [ready, check, filled] = rowsOf([
      [field(), {}],
      [field(), { sensitive: true, selected: false }],
      [field({ filled: true }), { selected: false }],
    ]);
    if (!ready || !check || !filled) throw new Error('no rows');

    expect(rowsToWrites([editRow(ready, 'a@example.com'), check, selectRow(filled, true)])).toEqual([
      { fieldId: ready.field.id, value: 'a@example.com', overwrite: false },
      { fieldId: filled.field.id, value: 'jordan@example.com', overwrite: true },
    ]);
  });
});

describe('shown names and values', () => {
  it('names a field by its label, else its placeholder or name', () => {
    expect(fieldName(field({ label: 'Email' }))).toBe('Email');
    expect(fieldName(field({ label: '', placeholder: 'you@example.com' }))).toBe('you@example.com');
    expect(fieldName(field({ label: '', name: 'candidate_phone' }))).toBe('candidate_phone');
    expect(fieldName(field({ label: '', name: '' }))).toBe('Unnamed field');
  });

  it('shows the label of a chosen option and a ticked checkbox as Yes', () => {
    const select = field({ kind: 'select', options: [{ value: 'UY', label: 'Uruguay' }] });
    const box = field({ kind: 'checkbox' });
    const [choice, tick] = rowsOf([
      [select, { key: 'country', value: 'UY' }],
      [box, { key: 'willingToRelocate', value: 'checked' }],
    ]);
    if (!choice || !tick) throw new Error('no rows');

    expect(shownValue(choice)).toBe('Uruguay');
    expect(shownValue(tick)).toBe('Yes');
  });
});
