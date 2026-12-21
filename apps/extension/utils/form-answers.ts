import type { FormField } from '@sabiobra/contracts';
import type { FormAnswer, FormQuestion } from '@sabiobra/text-writer';
import { isSensitiveQuestion } from './form-plan';
import { fieldName, type ReviewRow } from './form-review';

const YES_NO = ['Yes', 'No'];

/**
 * The questions for the model (ADR 0010): every supported field the form card left to the user and
 * the page left empty. A choice offers the labels of the form's own options; a single checkbox is Yes or No.
 */
export function formQuestions(rows: readonly ReviewRow[]): FormQuestion[] {
  return rows.filter(asked).map(({ field }) => {
    const options = optionsOf(field);
    return {
      id: field.id,
      label: fieldName(field),
      kind: options === null ? 'text' : field.kind === 'checkbox-group' ? 'choices' : 'choice',
      options: options ?? [],
      maxLength: field.maxLength,
      sensitive: isSensitiveQuestion(field),
    };
  });
}

function asked(row: ReviewRow): boolean {
  const { field } = row;
  return row.group === 'yours' && field.unsupported === null && field.filled !== true;
}

function optionsOf(field: FormField): string[] | null {
  if (field.kind === 'checkbox') return YES_NO;
  if (
    field.kind === 'select' ||
    field.kind === 'radio-group' ||
    field.kind === 'checkbox-group' ||
    (field.kind === 'combobox' && field.options.length > 0)
  ) {
    return field.options.map((option) => option.label);
  }
  return null;
}

/**
 * Puts the model's answers into the review: an answer to a question about the person goes under
 * Check before filling, never ticked; any other is ticked in Ready, marked when it is a guess.
 */
export function applyAnswers(rows: readonly ReviewRow[], answers: readonly FormAnswer[]): ReviewRow[] {
  const byId = new Map(answers.map((each) => [each.questionId, each]));
  return rows.map((row) => {
    const answer = byId.get(row.field.id);
    if (answer === undefined || answer.answer === null || !asked(row)) return row;
    const value = answerValue(row.field, answer.answer);
    if (value === null) return row;
    const sensitive = isSensitiveQuestion(row.field);
    return {
      ...row,
      group: sensitive ? 'check' : 'ready',
      proposed: value,
      value,
      selected: !sensitive,
      reason: null,
      guess: answer.guess,
      savedField: answer.savedField ?? null,
    };
  });
}

/**
 * What to write for an answer: the option value of its label, `checked` for Yes on a checkbox, and
 * for a checkbox group the positions of the chosen options (their values may repeat).
 */
function answerValue(field: FormField, answer: string): string | null {
  if (field.kind === 'checkbox') return answer === 'Yes' ? 'checked' : null;
  if (field.kind === 'checkbox-group') {
    const positions = answer.split('\n').map((label) => field.options.findIndex((option) => option.label === label));
    return positions.length > 0 && positions.every((position) => position >= 0) ? JSON.stringify(positions) : null;
  }
  if (optionsOf(field) === null) return answer;
  return field.options.find((option) => option.label === answer)?.value ?? null;
}
