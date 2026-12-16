import { type CvDocument, plainText } from '@sabiobra/contracts';

/** A CV of the skill, as the library keeps it. */
export interface BaseCvCandidate {
  id: string;
  document: CvDocument;
}

/** The fields of a job extraction requirement the pick reads. */
export interface JobRequirement {
  text: string;
  importance: 'required' | 'preferred' | 'unclear';
  category: string;
}

export interface BaseCvScore {
  fileId: string;
  score: number;
}

/** `tie` lists the CVs, in the given order, that the model compares (`cv-builder.select`). */
export type BaseCvPick =
  { kind: 'clear'; fileId: string; scores: BaseCvScore[] } | { kind: 'tie'; candidates: string[]; scores: BaseCvScore[] };

const WEIGHT = { required: 2, preferred: 1, unclear: 1 } as const;
const COMPARED_CATEGORIES = new Set(['skill', 'experience']);

/**
 * A CV leads clearly when it is ahead of another by both margins. Starting values, to be tuned on
 * synthetic postings and on real CVs checked locally.
 */
const MIN_LEAD_POINTS = 2;
const MIN_LEAD_SHARE = 0.25;

/** Words of requirements that say nothing about which CV fits. */
const STOP_WORDS = new Set(
  (
    'a an and are as at be by e.g etc for from in into is it of on or the to with within ' +
    'ability able background excellent experience experienced familiar familiarity good hands-on ' +
    'knowledge plus proficiency proficient proven solid strong skills understanding using working year years'
  ).split(' '),
);

/**
 * Picks the base CV by skill overlap without a model call (PROJECT.md §9.3, ADR 0003 decision 8).
 * Each skill or experience requirement adds its weight times the share of its terms the CV holds.
 */
export function pickBaseCv(cvs: readonly BaseCvCandidate[], requirements: readonly JobRequirement[]): BaseCvPick {
  const [only] = cvs;
  if (only === undefined) throw new Error('No CV to pick from');

  const wanted = requirements
    .filter((requirement) => COMPARED_CATEGORIES.has(requirement.category))
    .map((requirement) => ({ weight: WEIGHT[requirement.importance], terms: new Set(terms(requirement.text)) }))
    .filter(({ terms }) => terms.size > 0);

  const scores = cvs.map(({ id, document }) => {
    const held = new Set(terms(cvText(document)));
    const score = wanted.reduce(
      (sum, { weight, terms }) => sum + (weight * [...terms].filter((term) => held.has(term)).length) / terms.size,
      0,
    );
    return { fileId: id, score };
  });
  if (cvs.length === 1) return { kind: 'clear', fileId: only.id, scores };

  const top = Math.max(...scores.map(({ score }) => score));
  const close = scores.filter(({ score }) => top - score < MIN_LEAD_POINTS || top - score < top * MIN_LEAD_SHARE);
  const [leader] = close;
  if (close.length === 1 && leader !== undefined) return { kind: 'clear', fileId: leader.fileId, scores };
  return { kind: 'tie', candidates: close.map(({ fileId }) => fileId), scores };
}

/** The headline and the sections: contact lines name no skill. */
function cvText(document: CvDocument): string {
  const lines: string[] = [];
  const first = document.header.lines[0];
  // The same rule as the compact view: a link makes the first line a contact line.
  if (first !== undefined && first.every((run) => !run.link)) lines.push(plainText(first));
  for (const section of document.sections) {
    lines.push(section.heading);
    for (const block of section.blocks) {
      if (block.kind === 'entry') lines.push(plainText(block.title), plainText(block.dates));
      else lines.push(plainText(block.runs));
    }
  }
  return lines.join('\n');
}

/**
 * Lower-case terms that keep the symbols of technology names (C#, C++, .NET, Node.js); a full stop
 * at the end of a word is punctuation. Numbers alone ("5+") are not terms.
 */
function terms(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9.#+-]+/g) ?? [])
    .map((term) => term.replace(/\.+$/, '').replace(/^-+|-+$/g, ''))
    .filter((term) => /[a-z]/.test(term) && !STOP_WORDS.has(term));
}
