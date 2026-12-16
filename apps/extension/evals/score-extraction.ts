import type { PageCapture } from '@sabiobra/contracts';
import { z } from '@sabiobra/contracts/zod';
import { eligibilityKindSchema, requirementImportanceSchema, type JobExtraction } from '@sabiobra/job-analyzer';

// Same labels as packages/browser-tools/src/page-capture.fixtures.test.ts; `evidence` is the exact
// text that states the item on the page.
const expectedSchema = z.strictObject({
  description: z.string().min(1),
  title: z.string().min(1),
  requirements: z
    .array(z.strictObject({ text: z.string().min(1), importance: requirementImportanceSchema, evidence: z.string().min(1) }))
    .min(1),
  eligibility: z.array(z.strictObject({ kind: eligibilityKindSchema, evidence: z.string().min(1) })).default([]),
  notRequirements: z.array(z.string().min(1)).default([]),
  mustNotCapture: z.array(z.string().min(1)),
});

export type ExpectedExtraction = z.infer<typeof expectedSchema>;

export function parseExpected(json: unknown): ExpectedExtraction {
  return expectedSchema.parse(json);
}

/** Counts only: an eval report must not carry page text or model output (PROJECT.md §13). */
export interface ExtractionScore {
  titleCorrect: boolean;
  requirements: { expected: number; found: number; importanceCorrect: number };
  /** Duties, team practices, benefits and similar text extracted as requirements. */
  notRequirementsExtracted: number;
  /** Labelled texts of the non-requirements that were extracted. */
  extractedNotRequirements: string[];
  /** Extracted requirements that match no expected one, such as over-split or invented items. */
  unexpectedRequirements: number;
  /** `unexpected`: extracted conditions that match no expected one, such as a location label taken for a hiring condition. */
  eligibility: { expected: number; found: number; unexpected: number };
  /** Labelled texts of the synthetic fixture, never page or model text of real postings. */
  missed: string[];
  wrongImportance: string[];
}

function normalize(text: string): string {
  return text.replace(/\s+/g, ' ').trim().toLowerCase();
}

/** An extracted item matches a labelled one when one of its cited blocks contains the label's evidence. */
export function scoreExtraction(capture: PageCapture, extraction: JobExtraction, expected: ExpectedExtraction): ExtractionScore {
  const blockText = new Map(capture.blocks.map((block) => [block.id, normalize(block.text)]));
  const cites = (sourceBlockIds: string[], evidence: string) =>
    sourceBlockIds.some((id) => blockText.get(id)?.includes(normalize(evidence)) === true);

  let found = 0;
  let importanceCorrect = 0;
  const missed: string[] = [];
  const wrongImportance: string[] = [];
  const matched = new Set<number>();
  for (const label of expected.requirements) {
    // A block may state several requirements; any item citing it may be the one for this label.
    const candidates = extraction.requirements
      .map((item, index) => ({ item, index }))
      .filter(({ item }) => cites(item.sourceBlockIds, label.evidence));
    if (candidates.length === 0) {
      missed.push(label.text);
      continue;
    }
    found += 1;
    for (const { index } of candidates) matched.add(index);
    if (candidates.some(({ item }) => item.importance === label.importance)) importanceCorrect += 1;
    else wrongImportance.push(`${label.text} (expected ${label.importance})`);
  }

  let notRequirementsExtracted = 0;
  const extractedNotRequirements = new Set<string>();
  let unexpectedRequirements = 0;
  extraction.requirements.forEach((item, index) => {
    if (matched.has(index)) return;
    const label = expected.notRequirements.find((text) => cites(item.sourceBlockIds, text));
    if (label !== undefined) {
      notRequirementsExtracted += 1;
      extractedNotRequirements.add(label);
    } else unexpectedRequirements += 1;
  });

  const eligibilityFound = expected.eligibility.filter((label) =>
    extraction.eligibility.some((item) => item.kind === label.kind && cites(item.sourceBlockIds, label.evidence)),
  ).length;
  const unexpectedEligibility = extraction.eligibility.filter(
    (item) => !expected.eligibility.some((label) => item.kind === label.kind && cites(item.sourceBlockIds, label.evidence)),
  ).length;

  return {
    titleCorrect: extraction.title !== null && normalize(extraction.title.text) === normalize(expected.title),
    requirements: { expected: expected.requirements.length, found, importanceCorrect },
    notRequirementsExtracted,
    extractedNotRequirements: [...extractedNotRequirements],
    unexpectedRequirements,
    eligibility: { expected: expected.eligibility.length, found: eligibilityFound, unexpected: unexpectedEligibility },
    missed,
    wrongImportance,
  };
}
