import { criterionImportanceSchema } from '@sabiobra/contracts';
import { z } from '@sabiobra/contracts/zod';
import { eligibilityRefs, jobExtractionSchema } from '@sabiobra/job-analyzer';
import { accepted, criterionStatusSchema, eligibilityStatusSchema } from './score-fit';

// A scenario on where the job hires (ADR 0005 discussion, PROJECT.md §10.1): a hand-written
// extraction with only the location and the conditions, a synthetic About me and labels.
const locationFixtureSchema = z
  .strictObject({
    description: z.string().min(1),
    aboutMe: z.string().min(1),
    extraction: jobExtractionSchema,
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
  .refine((fixture) => fixture.eligibility.length === eligibilityRefs(fixture.extraction).length, {
    message: 'A location fixture needs one expected check per condition',
  });

export type LocationFixture = z.infer<typeof locationFixtureSchema>;

export function parseLocationFixture(json: unknown): LocationFixture {
  return locationFixtureSchema.parse(json);
}

interface Score {
  correct: number;
  expected: number;
  /** Labelled texts of the synthetic scenario and statuses, never model text. */
  wrong: { text: string; got: string; expected: string }[];
}

function score(labels: { text: string; expected: string[] }[], got: string[]): Score {
  const wrong = labels.flatMap((label, index) => {
    const status = got[index] ?? 'missing';
    return label.expected.includes(status) ? [] : [{ text: label.text, got: status, expected: label.expected.join(' or ') }];
  });
  return { correct: labels.length - wrong.length, expected: labels.length, wrong };
}

export function scoreLocation(
  fixture: LocationFixture,
  eligibility: string[],
  criteria: string[],
): { eligibility: Score; criteria: Score } {
  const refs = eligibilityRefs(fixture.extraction);
  return {
    eligibility: score(
      fixture.eligibility.map((label, index) => ({ text: refs[index]?.text ?? '', expected: label.expected })),
      eligibility,
    ),
    criteria: score(fixture.criteria, criteria),
  };
}
