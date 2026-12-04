import { modelChoiceKey, type ModelChoice, type PageCapture, type UserContext } from '@sabiobra/contracts';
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
import type { ActionModels } from './model-setting';
import { meter, type Stage, type StageUsage } from './usage';

/** Results of each stage, kept separately so a later run reuses whatever is still valid. */
export interface FitStages {
  extraction: ResultCache<JobExtraction>;
  matches: ResultCache<RequirementMatch[]>;
  criteria: ResultCache<CriterionResult[]>;
}

export interface FitInput {
  capture: PageCapture;
  /** The model of each step; steps may run on different providers (PROJECT.md §8.3). */
  models: ActionModels;
  context: UserContext;
  /** Sent to matching and the criteria check only; extraction stays neutral. */
  runInstruction: string;
  /** Names a step's model in the progress, so the user sees which steps go to the cloud. */
  describeModel?: (choice: ModelChoice) => string;
}

export interface FitReport {
  extraction: JobExtraction;
  facts: CandidateFact[];
  /** Null without About me, or when matching was skipped. */
  matches: RequirementMatch[] | null;
  /** Matching was skipped because a dealbreaker is not met. */
  matchSkipped: boolean;
  score: FitScore | null;
  criteria: UserContext['criteria'];
  criteriaResults: CriterionResult[];
  verdict: ReturnType<typeof criteriaVerdict>;
  /** Tokens of each stage that ran or was reused, in the order they ran. */
  usage: StageUsage[];
}

/** Fingerprint of everything a fit report depends on. */
export function fitKey(input: FitInput): string {
  return JSON.stringify([
    'check-fit',
    extractionKey(input.capture, modelChoiceKey(input.models['job-analyzer.extract'])),
    modelChoiceKey(input.models['job-analyzer.match']),
    modelChoiceKey(input.models['job-analyzer.criteria']),
    aboutMeFacts(input.context.aboutMe),
    input.context.criteria,
    input.runInstruction.trim(),
  ]);
}

/**
 * Extraction → criteria check → matching, each stage taken from its cache when already done.
 * Matching, the longest answer, is skipped when a dealbreaker rules the job out.
 */
export async function checkFit(
  generateFor: (choice: ModelChoice) => Generate,
  stages: FitStages,
  input: FitInput,
  signal: AbortSignal,
  setProgress: (progress: string) => void,
): Promise<FitReport> {
  const { capture, models, context } = input;
  const extract = models['job-analyzer.extract'];
  const match = models['job-analyzer.match'];
  const criteria = models['job-analyzer.criteria'];
  const options = { runInstruction: input.runInstruction };
  const facts = aboutMeFacts(context.aboutMe);
  const steps = [{ name: 'reading the job', model: extract }];
  if (context.criteria.length > 0) steps.push({ name: 'checking your criteria', model: criteria });
  if (facts.length > 0) steps.push({ name: 'matching your About me', model: match });
  let step = 0;
  const report = (index: number, detail: string) => {
    const current = steps[index];
    if (current === undefined) return;
    const model = input.describeModel ? ` · ${input.describeModel(current.model)}` : '';
    setProgress(`Step ${index + 1}/${steps.length}: ${current.name}${detail}${model}`);
  };
  const next = () => {
    report(step, '');
    step += 1;
  };
  const stepDetail = (detail: string) => report(step - 1, ` (${detail})`);
  const usage: StageUsage[] = [];
  const metered = async <T>(
    stage: Stage,
    model: ModelChoice,
    run: (generate: Generate) => Promise<{ value: T; reused: boolean }>,
  ): Promise<T> => {
    const counter = meter(stage, model, generateFor(model));
    const { value, reused } = await run(counter.generate);
    usage.push(counter.usage({ reused }));
    return value;
  };

  next();
  const extraction = await metered('extract', extract, (generate) =>
    stages.extraction.getOrCompute(extractionKey(capture, modelChoiceKey(extract)), () =>
      extractJob(generate, capture, extract.model, signal),
    ),
  );

  let criteriaResults: CriterionResult[] = [];
  if (context.criteria.length > 0) {
    // Reported per criterion below.
    step += 1;
    criteriaResults = await metered('criteria', criteria, (generate) =>
      stages.criteria.getOrCompute(criteriaKey(extraction, context.criteria, facts, modelChoiceKey(criteria), options), () =>
        checkCriteria(generate, extraction, context.criteria, facts, criteria.model, signal, options, (current, total) =>
          stepDetail(`${current}/${total}`),
        ),
      ),
    );
  }
  const verdict = criteriaVerdict(context.criteria, criteriaResults);

  const matchSkipped = facts.length > 0 && verdict?.verdict === 'not_a_fit';
  let matches: RequirementMatch[] | null = null;
  if (facts.length > 0 && !matchSkipped) {
    next();
    matches = await metered('match', match, (generate) =>
      stages.matches.getOrCompute(matchKey(extraction, facts, modelChoiceKey(match), options), () =>
        matchRequirements(generate, extraction, facts, match.model, signal, options),
      ),
    );
  }

  return {
    extraction,
    facts,
    matches,
    matchSkipped,
    score: matches === null ? null : fitScore(extraction.requirements, matches),
    criteria: context.criteria,
    criteriaResults,
    verdict,
    usage,
  };
}
