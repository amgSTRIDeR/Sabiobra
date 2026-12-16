import type { GenerateResult } from '@sabiobra/contracts';
import { criterionImportanceSchema } from '@sabiobra/contracts';
import { z } from '@sabiobra/contracts/zod';
import {
  eligibilityKindSchema,
  eligibilityRefs,
  fitScore,
  fitVerdict,
  jobExtractionSchema,
  jobRefs,
  parseCriterion,
  type CriterionResult,
  type EligibilityCheck,
  type JobExtraction,
  type RequirementMatch,
  type Verdict,
} from '@sabiobra/job-analyzer';

// One status, or the statuses that are all defensible for a borderline case; the first one is used
// for the expected fit score, and for the verdict where the model picked none of them.
export const accepted = <T extends string>(status: z.ZodEnum<{ [K in T]: K }>) =>
  z.union([
    status.transform((value): [T, ...T[]] => [value]),
    z
      .array(status)
      .min(2)
      .transform((values) => values as [T, ...T[]]),
  ]);

const matchStatusSchema = z.enum(['matched', 'partial', 'not_evidenced', 'unknown']);
export const criterionStatusSchema = z.enum(['met', 'not_met', 'unclear']);
export const eligibilityStatusSchema = z.enum(['meets', 'fails', 'unknown']);

// A scenario for matching and the criteria check (ADR 0002, C2): a hand-written extraction of a
// synthetic posting, so extraction errors do not mix in, a synthetic About me and criteria, and labels.
const fitFixtureSchema = z
  .strictObject({
    description: z.string().min(1),
    /** The job-postings fixture the extraction is written from. */
    posting: z.string().min(1),
    extraction: jobExtractionSchema,
    aboutMe: z.string().min(1),
    /** One per extracted requirement, in the same order. */
    matches: z.array(z.strictObject({ expected: accepted(matchStatusSchema), why: z.string().min(1) })),
    /** One per condition the analyzer checks (`eligibilityRefs`), in the same order. */
    eligibility: z.array(z.strictObject({ expected: accepted(eligibilityStatusSchema), why: z.string().min(1) })),
    criteria: z
      .array(
        z.strictObject({
          text: z.string().min(1),
          importance: criterionImportanceSchema,
          expected: accepted(criterionStatusSchema),
          why: z.string().min(1),
        }),
      )
      .min(1),
  })
  .refine((fixture) => fixture.matches.length === fixture.extraction.requirements.length, {
    message: 'A fit fixture needs one expected match per requirement',
  })
  .refine((fixture) => fixture.eligibility.length === eligibilityRefs(fixture.extraction).length, {
    message: 'A fit fixture needs one expected check per condition',
  });

export type FitFixture = z.infer<typeof fitFixtureSchema>;

export function parseFitFixture(json: unknown): FitFixture {
  return fitFixtureSchema.parse(json);
}

interface StatusScore {
  expected: number;
  correct: number;
  /** Labelled texts of the synthetic fixture, never model output. */
  wrong: { text: string; expected: string; got: string }[];
}

/** Counts and labelled texts only: an eval report must not carry model output (PROJECT.md §13). */
export interface FitEvalScore {
  matches: StatusScore;
  eligibility: StatusScore;
  criteria: StatusScore;
  score: { expected: number | null; got: number | null };
  verdict: { expected: Verdict | null; got: Verdict | null };
}

function scoreStatuses(labels: { text: string; expected: string[] }[], got: string[]): StatusScore {
  const wrong = labels.flatMap((label, index) => {
    const status = got[index] ?? 'missing';
    return label.expected.includes(status) ? [] : [{ text: label.text, expected: label.expected.join(' or '), got: status }];
  });
  return { expected: labels.length, correct: labels.length - wrong.length, wrong };
}

export function scoreFit(
  fixture: FitFixture,
  matches: RequirementMatch[],
  criteria: CriterionResult[],
  eligibility: EligibilityCheck[],
): FitEvalScore {
  const { requirements } = fixture.extraction;
  const refs = eligibilityRefs(fixture.extraction);
  // As for criteria: an accepted status the model picked stands as expected.
  const expectedChecks = fixture.eligibility.map(({ expected }, index) => ({
    id: refs[index]?.id ?? '',
    status: expected.find((status) => status === eligibility[index]?.status) ?? expected[0],
    factIds: [],
  }));
  const expectedMatches = fixture.matches.map(({ expected }, index) => ({
    id: `r${index + 1}`,
    status: expected[0],
    factIds: [],
  }));
  // An accepted status the model picked stands as expected, so only a wrong criterion makes the verdict wrong.
  const expectedCriteria = fixture.criteria.map(({ expected }, index) => ({
    id: `c${index + 1}`,
    status: expected.find((status) => status === criteria[index]?.status) ?? expected[0],
    sources: [],
    quote: '',
    reason: '',
  }));
  return {
    matches: scoreStatuses(
      fixture.matches.map(({ expected }, index) => ({ text: requirements[index]?.text ?? '', expected })),
      matches.map((match) => match.status),
    ),
    eligibility: scoreStatuses(
      fixture.eligibility.map(({ expected }, index) => ({ text: refs[index]?.text ?? '', expected })),
      eligibility.map((check) => check.status),
    ),
    criteria: scoreStatuses(
      fixture.criteria.map(({ text, expected }) => ({ text, expected })),
      criteria.map((result) => result.status),
    ),
    score: { expected: fitScore(requirements, expectedMatches).score, got: fitScore(requirements, matches).score },
    verdict: {
      expected: fitVerdict(expectedChecks, fixture.criteria, expectedCriteria)?.verdict ?? null,
      got: fitVerdict(eligibility, fixture.criteria, criteria)?.verdict ?? null,
    },
  };
}

export type CitationProblem = 'unknown_source' | 'quote_not_found';
/** Kinds of cited IDs that name no job item; the IDs themselves are model output. */
export type UnknownSourceKind = 'path' | 'missing_item' | 'block' | 'eligibility_kind' | 'text' | 'other';

const key = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, '');

function unknownSourceKind(source: string, extraction: JobExtraction): UnknownSourceKind {
  if (/\s/.test(source.trim())) return 'text';
  if (source.includes('.')) return 'path';
  if (/^b\d+$/i.test(source)) return 'block';
  // An item ID beyond the lists, or a fact this job does not state.
  const missingFacts = Object.entries(extraction)
    .filter(([, value]) => value === null)
    .map(([name]) => key(name));
  if (/^[er]\d+$/i.test(source) || missingFacts.includes(key(source))) return 'missing_item';
  if ((eligibilityKindSchema.options as readonly string[]).includes(source)) return 'eligibility_kind';
  return 'other';
}

/**
 * How a rejected quote differs from the job items; the quote itself is model output. Either "empty", or
 * one of "found_ignoring_punctuation", "words_in_job" (its words are there, not together) and
 * "new_words", plus "quote_marks" and "ellipsis" when it has them.
 */
export type QuoteShape = 'empty' | 'quote_marks' | 'ellipsis' | 'found_ignoring_punctuation' | 'words_in_job' | 'new_words';

const words = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}+#]+/gu, ' ')
    .trim();

function quoteShapes(quote: string, extraction: JobExtraction): QuoteShape[] {
  const quoteWords = words(quote);
  if (quoteWords === '') return ['empty'];
  const refs = jobRefs(extraction);
  const texts = [
    ...Object.values(refs.facts),
    ...refs.eligibility.map(({ text }) => text),
    ...refs.requirements.map(({ text }) => text),
  ].map(words);
  const jobWords = new Set(texts.flatMap((text) => text.split(' ')));
  const shapes: QuoteShape[] = [];
  if (/^\s*["'“”‘’«»]|["'“”‘’«»]\s*$/.test(quote)) shapes.push('quote_marks');
  if (/…|\.\.\./.test(quote)) shapes.push('ellipsis');
  if (texts.some((text) => ` ${text} `.includes(` ${quoteWords} `))) shapes.push('found_ignoring_punctuation');
  else if (quoteWords.split(' ').every((word) => jobWords.has(word))) shapes.push('words_in_job');
  else shapes.push('new_words');
  return shapes.sort();
}

const candidateFact = (source: string) => /^f\d+$/.test(source.split(/[./]/).pop() ?? source);

/** Whether the analyzer reads the cited name as a job item, by its own parser. */
function namesJobItem(source: string, extraction: JobExtraction): boolean {
  const probe = { status: 'unclear', sources: [source], quote: '', reason: '' };
  const result = {
    content: JSON.stringify(probe),
    finishReason: 'stop',
    usage: { promptTokens: null, outputTokens: null, totalDurationMs: null },
  };
  return parseCriterion(result, extraction, 'c').sources.length > 0;
}

/**
 * What the model answered for one criterion before the citation check, and why the check turned a
 * met or not met answer into unclear. Statuses, kinds and shapes only: the answer text stays out of the report.
 */
export function criterionAnswerCheck(
  result: GenerateResult,
  extraction: JobExtraction,
): {
  said: CriterionResult['status'];
  problem: CitationProblem | null;
  unknownSources: UnknownSourceKind[];
  quoteShapes: QuoteShape[];
} {
  const checked = parseCriterion(result, extraction, 'c');
  const answer = JSON.parse(result.content) as { status: CriterionResult['status']; sources: string[]; quote: string };
  const unknown = answer.sources.filter((source) => !candidateFact(source) && !namesJobItem(source, extraction));
  const unknownSources = [...new Set(unknown.map((source) => unknownSourceKind(source, extraction)))].sort();
  if (checked.status === answer.status) return { said: answer.status, problem: null, unknownSources, quoteShapes: [] };
  if (unknownSources.length > 0) return { said: answer.status, problem: 'unknown_source', unknownSources, quoteShapes: [] };
  return { said: answer.status, problem: 'quote_not_found', unknownSources, quoteShapes: quoteShapes(answer.quote, extraction) };
}
