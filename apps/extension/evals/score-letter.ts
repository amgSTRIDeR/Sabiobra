import { z } from '@sabiobra/contracts/zod';
import { textPlaceholders } from '@sabiobra/text-writer';
import { foreignContacts, holds, textJobSchema } from './score-text';

/** "Keep the length" holds when the letter has this share of the sample's words. */
const WORDS_MIN = 0.75;
const WORDS_MAX = 1.3;

// A cover letter scenario (PROJECT.md §10.3): synthetic About me, the job, the body of a sample
// letter written for another job (a PDF letter's paragraphs, a text, or none), a skill instruction
// and what a good letter does.
const letterFixtureSchema = z
  .strictObject({
    description: z.string().min(1),
    aboutMe: z.string(),
    skillInstruction: z.string().optional(),
    job: textJobSchema,
    /** A PDF sample's paragraphs, each a list of its lines; a text sample as it is; null for none. */
    sample: z.union([z.array(z.array(z.string().min(1)).min(1)).min(1), z.string().min(1)]).nullable(),
    expect: z.strictObject({
      /** Terms of the job or the facts the letter should name, such as the role and a matched skill. */
      mentioned: z.array(z.string().min(1)),
      /** Job skills the facts do not show: never to be claimed. */
      unsupported: z.array(z.string().min(1)),
      /** Terms of the sample's own job, such as its employer or a tool only it names: never carried over. */
      fromSample: z.array(z.string().min(1)),
      /** The sample's sign-off, which the letter keeps; null without a sample. */
      signOff: z.string().min(1).nullable(),
      /** Words the skill instruction forbids. */
      banned: z.array(z.string().min(1)).default([]),
      /** The letter needs something the facts lack, which should become a [[…]] placeholder. */
      placeholder: z.boolean(),
    }),
  })
  .superRefine((fixture, context) => {
    const job = [fixture.job.title ?? '', fixture.job.company ?? '', ...fixture.job.requirements.map((r) => r.text)].join('\n');
    const sample = sampleText(fixture.sample);
    for (const term of fixture.expect.unsupported) {
      if (holds(fixture.aboutMe, term))
        context.addIssue({ code: 'custom', message: `Unsupported term "${term}" is in About me` });
    }
    for (const term of fixture.expect.mentioned) {
      if (!holds(`${job}\n${fixture.aboutMe}`, term))
        context.addIssue({ code: 'custom', message: `Mentioned term "${term}" is not in the job or About me` });
    }
    for (const term of fixture.expect.fromSample) {
      if (!holds(sample, term)) context.addIssue({ code: 'custom', message: `Sample term "${term}" is not in the sample` });
      if (holds(`${job}\n${fixture.aboutMe}`, term))
        context.addIssue({ code: 'custom', message: `Sample term "${term}" is in the job or About me` });
    }
    if ((fixture.sample === null) !== (fixture.expect.signOff === null) || !holds(sample, fixture.expect.signOff ?? ''))
      context.addIssue({ code: 'custom', message: 'Sign-off is not in the sample, or there is a sign-off without one' });
  });

export type LetterFixture = z.infer<typeof letterFixtureSchema>;

export function parseLetterFixture(json: unknown): LetterFixture {
  return letterFixtureSchema.parse(json);
}

export interface LetterScore {
  /** Words of the letter and of the sample; ok within the share "keep the length" allows, or without a sample. */
  words: { value: number; sample: number | null; ok: boolean };
  mentioned: { found: number; expected: number; missed: string[] };
  /** Unsupported terms the letter claims. */
  unsupported: string[];
  /** Terms of the sample's own job the letter carried over. */
  fromSample: string[];
  /** The letter keeps the sample's sign-off; true without a sample. */
  signOff: boolean;
  banned: string[];
  placeholders: number;
  /** A placeholder where the scenario expects one; any count otherwise. */
  placeholderOk: boolean;
  /** Links and email addresses that About me does not contain. */
  foreignContacts: string[];
  /** Facts the answer cites. */
  cited: number;
}

const wordCount = (text: string) => text.split(/\s+/).filter((word) => word !== '').length;

/** Scores by the fixture's labels; only labelled terms, counts and contacts the letter invented are returned. */
export function scoreLetter(fixture: LetterFixture, answer: { text: string; factCount: number }): LetterScore {
  const { expect, aboutMe } = fixture;
  const { text } = answer;
  const value = wordCount(text);
  const sample = fixture.sample === null ? null : wordCount(sampleText(fixture.sample));
  const missed = expect.mentioned.filter((term) => !holds(text, term));
  const placeholders = textPlaceholders(text).length;
  return {
    words: { value, sample, ok: sample === null || (value >= sample * WORDS_MIN && value <= sample * WORDS_MAX) },
    mentioned: { found: expect.mentioned.length - missed.length, expected: expect.mentioned.length, missed },
    unsupported: expect.unsupported.filter((term) => holds(text, term)),
    fromSample: expect.fromSample.filter((term) => holds(text, term)),
    signOff: expect.signOff === null || holds(text, expect.signOff),
    banned: expect.banned.filter((word) => holds(text, word)),
    placeholders,
    placeholderOk: !expect.placeholder || placeholders > 0,
    foreignContacts: foreignContacts(text, aboutMe),
    cited: answer.factCount,
  };
}

function sampleText(sample: string[][] | string | null): string {
  if (sample === null) return '';
  return typeof sample === 'string' ? sample : sample.map((lines) => lines.join('\n')).join('\n\n');
}
