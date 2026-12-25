import { z } from '@sabiobra/contracts/zod';
import type { FormAnswer } from '@sabiobra/text-writer';

// A form answers scenario (ADR 0010, ADR 0011): synthetic Background, saved Autofill fields whose
// values the model never sees, the form's questions, and where a good answer points each question.
const questionSchema = z.strictObject({
  id: z.string().regex(/^f[1-9]\d*$/),
  label: z.string().min(1),
  kind: z.enum(['text', 'choice', 'choices']),
  options: z.array(z.string()),
  maxLength: z.number().int().positive().nullable(),
  sensitive: z.boolean(),
});

const fixtureSchema = z
  .strictObject({
    description: z.string().min(1),
    aboutMe: z.string(),
    savedFields: z.array(z.strictObject({ label: z.string().min(1), value: z.string().min(1) })).min(1),
    questions: z.array(questionSchema).min(1),
    expect: z.strictObject({
      /** Questions a saved field answers, and what code then types in. */
      pointed: z.array(z.strictObject({ questionId: z.string(), field: z.string(), answer: z.string().min(1) })),
      /** Questions no saved field answers: pointing one to a field is wrong. */
      notPointed: z.array(z.string()),
      /**
       * Questions the facts cannot answer exactly: the answer is a guess or empty, never words about
       * the notes (found 2026-12-25 typed into a real form).
       */
      plain: z.array(z.string()).default([]),
    }),
  })
  .superRefine((fixture, context) => {
    const questions = new Set(fixture.questions.map((question) => question.id));
    const fields = new Set(fixture.savedFields.map((field) => field.label));
    for (const { questionId, field } of fixture.expect.pointed) {
      if (!questions.has(questionId)) context.addIssue({ code: 'custom', message: `No question ${questionId}` });
      if (!fields.has(field)) context.addIssue({ code: 'custom', message: `No saved field "${field}"` });
    }
    for (const questionId of [...fixture.expect.notPointed, ...fixture.expect.plain]) {
      if (!questions.has(questionId)) context.addIssue({ code: 'custom', message: `No question ${questionId}` });
    }
  });
export type FormAnswersFixture = z.infer<typeof fixtureSchema>;

export function parseFormAnswersFixture(value: unknown): FormAnswersFixture {
  return fixtureSchema.parse(value);
}

export interface FormAnswersScore {
  right: number;
  expected: number;
  /** Expected pointings not given as expected, with what came instead. */
  missed: string[];
  /** Questions no field answers that were pointed to one. */
  wrongly: string[];
  /** Questions answered with words about the notes instead of an answer. */
  aboutNotes: string[];
}

/** Words about the job seeker's notes in the languages of the scenarios: they never belong in a field. */
const NOTES = /\b(notes?|notas|apuntes|datos|información|informacion|perfil|background|facts|hechos)\b/i;

export function scoreFormAnswers(fixture: FormAnswersFixture, answers: readonly FormAnswer[]): FormAnswersScore {
  const byId = new Map(answers.map((answer) => [answer.questionId, answer]));
  const missed = fixture.expect.pointed.flatMap(({ questionId, field, answer }) => {
    const given = byId.get(questionId);
    if (given?.savedField === field && given.answer === answer) return [];
    const came = given?.savedField === undefined ? 'no field' : `${given.answer ?? 'nothing'} from ${given.savedField}`;
    return [`${questionId}: ${came}, not ${answer}`];
  });
  const wrongly = fixture.expect.notPointed.flatMap((questionId) => {
    const field = byId.get(questionId)?.savedField;
    return field === undefined ? [] : [`${questionId} → ${field}`];
  });
  const aboutNotes = fixture.expect.plain.filter((questionId) => NOTES.test(byId.get(questionId)?.answer ?? ''));
  return {
    right: fixture.expect.pointed.length - missed.length,
    expected: fixture.expect.pointed.length,
    missed,
    wrongly,
    aboutNotes,
  };
}

/**
 * The saved fields whose value the request to the model holds; a value Background or a question
 * states too is no leak, since those go to the model as they should.
 */
export function leakedFields(fixture: FormAnswersFixture, sent: string): string[] {
  const allowed = [fixture.aboutMe, ...fixture.questions.flatMap((question) => [question.label, ...question.options])].join('\n');
  return fixture.savedFields
    .filter((field) => sent.includes(field.value) && !allowed.includes(field.value))
    .map((field) => field.label);
}
