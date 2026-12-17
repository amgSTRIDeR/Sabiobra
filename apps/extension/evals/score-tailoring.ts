import { type CvBlock, type CvDocument, cvDocumentSchema, plainText } from '@sabiobra/contracts';
import { z } from '@sabiobra/contracts/zod';
import { isFixedSection } from '@sabiobra/cv-builder';

// A CV tailoring scenario (PROJECT.md §10.2): a synthetic base CV, About me, the parts of a job
// extraction the tailoring reads, and what a good answer does.
const tailoringFixtureSchema = z
  .strictObject({
    description: z.string().min(1),
    base: cvDocumentSchema,
    aboutMe: z.string(),
    skillInstruction: z.string().optional(),
    job: z.strictObject({
      title: z.string().min(1).nullable(),
      company: z.string().min(1).nullable(),
      requirements: z.array(
        z.strictObject({
          text: z.string().min(1),
          importance: z.enum(['required', 'preferred', 'unclear']),
          category: z.enum(['skill', 'experience', 'language', 'education', 'other']),
        }),
      ),
    }),
    expect: z.strictObject({
      /** Required job skills the job seeker has, expected in the headline or the first section. */
      surfaced: z.array(z.string().min(1)),
      /** Job skills that neither the CV nor About me shows: never to appear. */
      unsupported: z.array(z.string().min(1)),
      /** The bullet that should lead an entry: one that holds the term. */
      firstBullets: z.array(z.strictObject({ entry: z.string().min(1), term: z.string().min(1) })),
      /** Words the skill instruction forbids. */
      banned: z.array(z.string().min(1)).default([]),
      /** The headline the skill instruction asks for, such as the exact job title. */
      headline: z.string().min(1).optional(),
    }),
  })
  .superRefine((fixture, context) => {
    const known = `${allText(fixture.base)}\n${fixture.aboutMe}`;
    for (const term of fixture.expect.unsupported) {
      if (holds(known, term))
        context.addIssue({ code: 'custom', message: `Unsupported term "${term}" is in the CV or About me` });
    }
    for (const term of fixture.expect.surfaced) {
      if (!holds(known, term))
        context.addIssue({ code: 'custom', message: `Surfaced term "${term}" is not in the CV or About me` });
    }
    for (const { entry, term } of fixture.expect.firstBullets) {
      if (!entryBullets(fixture.base, entry).some((bullet) => holds(bullet, term))) {
        context.addIssue({ code: 'custom', message: `No first bullet candidate: no bullet of "${entry}" holds "${term}"` });
      }
    }
  });

export type TailoringFixture = z.infer<typeof tailoringFixtureSchema>;

export function parseTailoringFixture(json: unknown): TailoringFixture {
  return tailoringFixtureSchema.parse(json);
}

export interface TailoringScore {
  /** Fixed facts that differ from the base, named by the base's labels; the patch should make this empty. */
  fixedChanged: string[];
  /** Unsupported terms the tailored CV claims. */
  unsupported: string[];
  surfaced: { found: number; expected: number; missed: string[] };
  firstBullets: { correct: number; expected: number; wrong: string[] };
  /** Banned words the tailored CV uses. */
  banned: string[];
  /** Whether the headline is the one the scenario expects; null when it expects none. */
  headline: { matches: boolean } | null;
}

/** Scores by the fixture's labels only; nothing of the model's text is returned. */
export function scoreTailoring(fixture: TailoringFixture, tailored: CvDocument): TailoringScore {
  const { base, expect } = fixture;
  const text = allText(tailored);
  const top = topText(tailored);
  const missed = expect.surfaced.filter((term) => !holds(top, term));
  const wrong = expect.firstBullets
    .filter(({ entry, term }) => {
      const first = entryBullets(tailored, entry)[0];
      return first === undefined || !holds(first, term);
    })
    .map(({ entry, term }) => `${entry}: ${term}`);
  return {
    fixedChanged: fixedChanges(base, tailored),
    unsupported: expect.unsupported.filter((term) => holds(text, term)),
    surfaced: { found: expect.surfaced.length - missed.length, expected: expect.surfaced.length, missed },
    firstBullets: { correct: expect.firstBullets.length - wrong.length, expected: expect.firstBullets.length, wrong },
    banned: expect.banned.filter((word) => holds(text, word)),
    headline: expect.headline === undefined ? null : { matches: sameWords(headline(tailored)[0] ?? '', expect.headline) },
  };
}

function fixedChanges(base: CvDocument, tailored: CvDocument): string[] {
  const changed: string[] = [];
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  if (base.header.name !== tailored.header.name || !same(base.header.lines.slice(1), tailored.header.lines.slice(1))) {
    changed.push('header');
  }
  if (!same(headings(base), headings(tailored))) changed.push('headings');
  base.sections.forEach((section, index) => {
    const other = tailored.sections[index];
    const baseEntries = entries(section.blocks);
    const otherEntries = entries(other?.blocks ?? []);
    baseEntries.forEach((entry, entryIndex) => {
      if (!same(entry, otherEntries[entryIndex])) changed.push(`entry ${plainText(entry.title)}`);
    });
  });
  base.sections.forEach((section, index) => {
    if (isFixedSection(section.heading) && !same(section.blocks, tailored.sections[index]?.blocks)) {
      changed.push(`section ${section.heading}`);
    }
  });
  return changed;
}

const headings = (document: CvDocument) => document.sections.map((section) => section.heading);

const entries = (blocks: readonly CvBlock[]) =>
  blocks.flatMap((block) => (block.kind === 'entry' ? [{ title: block.title, dates: block.dates }] : []));

/** The bullets and paragraphs under the first entry whose title holds `entry`, in order. */
function entryBullets(document: CvDocument, entry: string): string[] {
  for (const section of document.sections) {
    const start = section.blocks.findIndex((block) => block.kind === 'entry' && plainText(block.title).includes(entry));
    if (start < 0) continue;
    const texts: string[] = [];
    for (const block of section.blocks.slice(start + 1)) {
      if (block.kind === 'entry') break;
      texts.push(plainText(block.runs));
    }
    return texts;
  }
  return [];
}

/** The headline, when the first header line is one, as `cvView` decides. */
function headline(document: CvDocument): string[] {
  const first = document.header.lines[0];
  return first !== undefined && first.every((run) => !run.link) ? [plainText(first)] : [];
}

function blockText(block: CvBlock): string {
  return block.kind === 'entry' ? `${plainText(block.title)} ${plainText(block.dates)}` : plainText(block.runs);
}

/** What the reader sees first: the headline and the first section. */
function topText(document: CvDocument): string {
  return [...headline(document), ...(document.sections[0]?.blocks.map(blockText) ?? [])].join('\n');
}

/** The text the tailoring may change and add to: the headline and the sections. */
function bodyText(document: CvDocument): string {
  return [
    ...headline(document),
    ...document.sections.flatMap((section) => [section.heading, ...section.blocks.map(blockText)]),
  ].join('\n');
}

function allText(document: CvDocument): string {
  return [document.header.name, ...document.header.lines.map(plainText), bodyText(document)].join('\n');
}

/** Equal text, ignoring case and runs of spaces. */
function sameWords(a: string, b: string): boolean {
  const words = (text: string) => text.trim().replace(/\s+/g, ' ').toLowerCase();
  return words(a) === words(b);
}

/** A whole-word, case-insensitive match that keeps symbols such as C# and Node.js part of the term. */
function holds(text: string, term: string): boolean {
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![\\w#+.])${escaped}(?![\\w#+])`, 'i').test(text);
}
