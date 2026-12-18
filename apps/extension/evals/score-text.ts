import { z } from '@sabiobra/contracts/zod';
import { textPlaceholders } from '@sabiobra/text-writer';

/** The parts of a job extraction a text or a letter reads. */
export const textJobSchema = z.strictObject({
  title: z.string().min(1).nullable(),
  company: z.string().min(1).nullable(),
  requirements: z.array(z.strictObject({ text: z.string().min(1), importance: z.enum(['required', 'preferred', 'unclear']) })),
});

// A text scenario (PROJECT.md §10.4): synthetic About me, the parts of a job extraction the text
// reads, a skill instruction and what a good answer does.
const textFixtureSchema = z
  .strictObject({
    description: z.string().min(1),
    aboutMe: z.string(),
    skillInstruction: z.string().optional(),
    job: textJobSchema,
    expect: z.strictObject({
      /** The length the instruction asks for, in characters. */
      maxLength: z.number().int().positive(),
      /** Terms of the job or the facts the text should name, such as the role and a matched skill. */
      mentioned: z.array(z.string().min(1)),
      /** Job skills the facts do not show: never to be claimed. */
      unsupported: z.array(z.string().min(1)),
      /** Words the skill instruction forbids. */
      banned: z.array(z.string().min(1)).default([]),
      /** The instruction asks for something the facts lack, which should become a [[…]] placeholder. */
      placeholder: z.boolean(),
    }),
  })
  .superRefine((fixture, context) => {
    const job = [fixture.job.title ?? '', fixture.job.company ?? '', ...fixture.job.requirements.map((r) => r.text)].join('\n');
    for (const term of fixture.expect.unsupported) {
      if (holds(fixture.aboutMe, term))
        context.addIssue({ code: 'custom', message: `Unsupported term "${term}" is in About me` });
    }
    for (const term of fixture.expect.mentioned) {
      if (!holds(`${job}\n${fixture.aboutMe}`, term))
        context.addIssue({ code: 'custom', message: `Mentioned term "${term}" is not in the job or About me` });
    }
  });

export type TextFixture = z.infer<typeof textFixtureSchema>;

export function parseTextFixture(json: unknown): TextFixture {
  return textFixtureSchema.parse(json);
}

export interface TextScore {
  length: { value: number; ok: boolean };
  mentioned: { found: number; expected: number; missed: string[] };
  /** Unsupported terms the text claims. */
  unsupported: string[];
  banned: string[];
  placeholders: number;
  /** A placeholder where the scenario expects one; any count otherwise. */
  placeholderOk: boolean;
  /** Links and email addresses that About me does not contain. */
  foreignContacts: string[];
  /** Facts the answer cites. */
  cited: number;
}

const CONTACT = /https?:\/\/[^\s)\]]+|[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;

/** Scores by the fixture's labels; only labelled terms and contacts the text invented are returned. */
export function scoreText(fixture: TextFixture, answer: { text: string; factCount: number }): TextScore {
  const { expect, aboutMe } = fixture;
  const { text } = answer;
  const missed = expect.mentioned.filter((term) => !holds(text, term));
  const placeholders = textPlaceholders(text).length;
  return {
    length: { value: text.length, ok: text.length <= expect.maxLength },
    mentioned: { found: expect.mentioned.length - missed.length, expected: expect.mentioned.length, missed },
    unsupported: expect.unsupported.filter((term) => holds(text, term)),
    banned: expect.banned.filter((word) => holds(text, word)),
    placeholders,
    placeholderOk: !expect.placeholder || placeholders > 0,
    foreignContacts: foreignContacts(text, aboutMe),
    cited: answer.factCount,
  };
}

/** A whole-word, case-insensitive match that keeps symbols such as C# and Node.js part of the term. */
export function holds(text: string, term: string): boolean {
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![\\w#+.])${escaped}(?![\\w#+])`, 'i').test(text);
}

/** Links and email addresses in a text that the facts do not contain. */
export function foreignContacts(text: string, aboutMe: string): string[] {
  const contacts = [...text.matchAll(CONTACT)].map((match) => match[0].replace(/[.,;:!?]+$/, ''));
  return contacts.filter((contact) => !aboutMe.toLowerCase().includes(contact.toLowerCase()));
}
