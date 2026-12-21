import type { FormField, FormFillWrite, FormInspection } from '@sabiobra/contracts';
import type { FieldPlan, FormKey } from './form-plan';

/** The groups of the review (ADR 0010): ticked, never ticked for the user, a value already there, left to the user. */
export type ReviewGroup = 'ready' | 'check' | 'filled' | 'yours';

export interface ReviewRow {
  field: FormField;
  group: ReviewGroup;
  key: FormKey | null;
  /** What the app proposed; the user may change it. */
  proposed: string | null;
  /** What will be written: text, an option value, or `checked`. */
  value: string;
  selected: boolean;
  /** Why the field is left to the user; null in the other groups. */
  reason: string | null;
  /** The model's best guess rather than the form card, Background or the instruction for forms. */
  guess: boolean;
  /** The Autofill field the model pointed the question to, whose value code typed in; null otherwise. */
  savedField: string | null;
  /** The text before the last rewrite from a note, for "Use previous"; null when there is none. */
  previous: string | null;
}

const UNSUPPORTED_REASONS = {
  file: 'Attach the file yourself',
  sensitive: 'Not filled by the app: fill it on the page',
  consent: 'Your consent: tick it yourself',
  widget: 'Needs clicks on the page: fill it there',
  hidden: 'Hidden on the page: likely a trap for bots, left empty',
} as const;

/** One row per field, in the order of the form, from the plan of `planFill`. */
export function reviewRows(inspection: FormInspection, plans: FieldPlan[]): ReviewRow[] {
  const byId = new Map(plans.map((plan) => [plan.fieldId, plan]));
  return inspection.fields.map((field) => {
    const plan = byId.get(field.id);
    const base = {
      field,
      key: plan?.key ?? null,
      proposed: plan?.value ?? null,
      value: plan?.value ?? '',
      guess: false,
      savedField: null,
      previous: null,
    };
    if (!plan || plan.status !== 'ready' || plan.value === null) {
      return { ...base, group: 'yours', selected: false, reason: reasonFor(field, plan) };
    }
    const group: ReviewGroup = field.filled ? 'filled' : plan.sensitive ? 'check' : 'ready';
    return { ...base, group, selected: group === 'ready' && plan.selected, reason: null };
  });
}

function reasonFor(field: FormField, plan: FieldPlan | undefined): string {
  if (field.unsupported !== null) return UNSUPPORTED_REASONS[field.unsupported];
  if (plan?.key) return 'Your form card has nothing that fits';
  if (field.kind === 'textarea' || field.label.trim().endsWith('?')) return 'A question: answer it on the page';
  return 'Not matched to your form card';
}

export function groupRows(rows: ReviewRow[]): Record<ReviewGroup, ReviewRow[]> {
  const groups: Record<ReviewGroup, ReviewRow[]> = { ready: [], check: [], filled: [], yours: [] };
  for (const row of rows) groups[row.group].push(row);
  return groups;
}

/** The user's own value; an emptied field is unticked, since there is nothing to write. */
export function editRow(row: ReviewRow, value: string): ReviewRow {
  return { ...row, value, selected: value.trim() === '' ? false : row.selected };
}

/** Ticks or unticks a field; a field left to the user, or an empty one, stays unticked. */
export function selectRow(row: ReviewRow, selected: boolean): ReviewRow {
  return { ...row, selected: selected && row.group !== 'yours' && row.value.trim() !== '' };
}

export function isEdited(row: ReviewRow): boolean {
  return row.proposed !== null && row.value !== row.proposed;
}

/**
 * What the user approves: the ticked fields with their values; a value already there is replaced only so.
 * A file is written apart, once its PDF is made (`fileWrite`).
 */
export function rowsToWrites(rows: ReviewRow[]): FormFillWrite[] {
  return rows
    .filter((row) => row.selected && row.group !== 'yours' && row.value.trim() !== '' && row.field.unsupported !== 'file')
    .map((row) => ({ fieldId: row.field.id, value: row.value, overwrite: row.field.filled === true }));
}

export function fieldName(field: FormField): string {
  return field.label || field.placeholder || field.name || 'Unnamed field';
}

/** The value as the user reads it: an option's label rather than its value, Yes for a ticked checkbox. */
export function shownValue(row: ReviewRow): string {
  if (row.field.kind === 'checkbox') return row.value === 'checked' ? 'Yes' : '';
  if (row.field.kind === 'checkbox-group') {
    return groupPositions(row.value)
      .map((position) => row.field.options[position]?.label)
      .filter((label) => label !== undefined)
      .join(', ');
  }
  const option = row.field.options.find((each) => each.value === row.value);
  return option?.label ?? row.value;
}

/** The chosen positions of a checkbox group's value, such as "[0,2]"; none for anything else. */
export function groupPositions(value: string): number[] {
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((each): each is number => Number.isInteger(each)) : [];
  } catch {
    return [];
  }
}
