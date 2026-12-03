import type { PageCapture, UserContext } from '@sabiobra/contracts';
import type { ResultCache } from '@sabiobra/core';
import {
  aboutMeFacts,
  checkCriteria,
  criteriaKey,
  criteriaVerdict,
  extractionKey,
  extractJob,
  fitScore,
  matchKey,
  matchRequirements,
  type CandidateFact,
  type CriterionResult,
  type FitScore,
  type Generate,
  type JobExtraction,
  type RequirementMatch,
} from '@sabiobra/job-analyzer';

/** Results of each stage, kept separately so a later run reuses whatever is still valid. */
export interface FitStages {
  extraction: ResultCache<JobExtraction>;
  matches: ResultCache<RequirementMatch[]>;
  criteria: ResultCache<CriterionResult[]>;
}

export interface FitInput {
  capture: PageCapture;
  model: string;
  context: UserContext;
  /** Sent to matching and the criteria check only; extraction stays neutral. */
  runInstruction: string;
}

export interface FitReport {
  extraction: JobExtraction;
  facts: CandidateFact[];
  /** Null without About me: there is nothing to match against. */
  matches: RequirementMatch[] | null;
  score: FitScore | null;
  criteria: UserContext['criteria'];
  criteriaResults: CriterionResult[];
  verdict: ReturnType<typeof criteriaVerdict>;
}

/** Fingerprint of everything a fit report depends on. */
export function fitKey(input: FitInput): string {
  return JSON.stringify([
    'check-fit',
    extractionKey(input.capture, input.model),
    aboutMeFacts(input.context.aboutMe),
    input.context.criteria,
    input.runInstruction.trim(),
  ]);
}

/** Extraction → matching → criteria check, each stage taken from its cache when already done. */
export async function checkFit(
  generate: Generate,
  stages: FitStages,
  input: FitInput,
  signal: AbortSignal,
  setProgress: (progress: string) => void,
): Promise<FitReport> {
  const { capture, model, context } = input;
  const options = { runInstruction: input.runInstruction };
  const facts = aboutMeFacts(context.aboutMe);
  const steps = ['reading the job'];
  if (facts.length > 0) steps.push('matching your About me');
  if (context.criteria.length > 0) steps.push('checking your criteria');
  let step = 0;
  const next = () => {
    setProgress(`Step ${step + 1}/${steps.length}: ${steps[step]}`);
    step += 1;
  };
  const stepDetail = (detail: string) => setProgress(`Step ${step}/${steps.length}: ${steps[step - 1]} (${detail})`);

  next();
  const { value: extraction } = await stages.extraction.getOrCompute(extractionKey(capture, model), () =>
    extractJob(generate, capture, model, signal),
  );

  let matches: RequirementMatch[] | null = null;
  if (facts.length > 0) {
    next();
    ({ value: matches } = await stages.matches.getOrCompute(matchKey(extraction, facts, model, options), () =>
      matchRequirements(generate, extraction, facts, model, signal, options),
    ));
  }

  let criteriaResults: CriterionResult[] = [];
  if (context.criteria.length > 0) {
    // Reported per criterion below.
    step += 1;
    ({ value: criteriaResults } = await stages.criteria.getOrCompute(
      criteriaKey(extraction, context.criteria, facts, model, options),
      () =>
        checkCriteria(generate, extraction, context.criteria, facts, model, signal, options, (current, total) =>
          stepDetail(`${current}/${total}`),
        ),
    ));
  }

  return {
    extraction,
    facts,
    matches,
    score: matches === null ? null : fitScore(extraction.requirements, matches),
    criteria: context.criteria,
    criteriaResults,
    verdict: criteriaVerdict(context.criteria, criteriaResults),
  };
}
