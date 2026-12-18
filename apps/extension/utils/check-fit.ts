import { modelChoiceKey, type ModelChoice, type PageCapture, type UserContext } from '@sabiobra/contracts';
import type { ResultCache } from '@sabiobra/core';
import {
  aboutMeFacts,
  checkCriteria,
  checkEligibility,
  criteriaKey,
  eligibilityKey,
  eligibilityRefs,
  extractionKey,
  extractJob,
  fitScore,
  fitVerdict,
  matchKey,
  matchRequirements,
  type CandidateFact,
  type CriterionResult,
  type EligibilityCheck,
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
  eligibility: ResultCache<EligibilityCheck[]>;
  matches: ResultCache<RequirementMatch[]>;
  criteria: ResultCache<CriterionResult[]>;
}

export interface FitInput {
  capture: PageCapture;
  /** The model of each step: the one model with the effort code sets for the step (ADR 0004). */
  models: ActionModels;
  context: UserContext;
  /** Sent to every step but extraction, which stays neutral. */
  skillInstruction: string;
  /** Names a step's model in the progress, so the user sees where the data goes. */
  describeModel?: (choice: ModelChoice) => string;
}

export interface FitReport {
  extraction: JobExtraction;
  facts: CandidateFact[];
  /** Legal and geographic conditions of the job checked against About me; empty without either. */
  eligibility: EligibilityCheck[];
  /** Null without About me, or when matching was skipped. */
  matches: RequirementMatch[] | null;
  /** Matching was skipped because a condition or a dealbreaker rules the job out. */
  matchSkipped: boolean;
  score: FitScore | null;
  criteria: UserContext['criteria'];
  criteriaResults: CriterionResult[];
  verdict: ReturnType<typeof fitVerdict>;
  /** Tokens of each stage that ran or was reused, in the order they ran. */
  usage: StageUsage[];
}

/** The step of the check that runs now: its index from 0, the number of steps and what it does. */
export interface FitProgress {
  step: number;
  steps: number;
  text: string;
}

/** Each step of the check and the action whose model it runs on; the eligibility check runs on the criteria model. */
const STEP_MODEL = {
  'reading the job': 'job-analyzer.extract',
  'checking eligibility': 'job-analyzer.criteria',
  'checking your criteria': 'job-analyzer.criteria',
  'matching your background': 'job-analyzer.match',
} as const satisfies Record<string, keyof ActionModels>;

/** The profile as the check sees it: criteria turned off are neither checked nor reported. */
export function checkedContext(context: UserContext): UserContext {
  return { ...context, criteria: context.criteria.filter((criterion) => criterion.importance !== 'off') };
}

/** The criteria as the model sees them: a title is the user's short name, so changing it changes no result. */
function withoutTitles(criteria: UserContext['criteria']): UserContext['criteria'] {
  return criteria.map(({ title: _title, ...criterion }) => criterion);
}

/** The steps the check runs for this profile; a ruled-out job skips the last ones. */
function fitSteps(profile: UserContext): (keyof typeof STEP_MODEL)[] {
  const context = checkedContext(profile);
  const facts = aboutMeFacts(context.aboutMe).length > 0;
  return [
    'reading the job',
    ...(facts ? (['checking eligibility'] as const) : []),
    ...(context.criteria.length > 0 ? (['checking your criteria'] as const) : []),
    ...(facts ? (['matching your background'] as const) : []),
  ];
}

/** How many steps the check runs for this profile, known before it starts. */
export function fitStepCount(context: UserContext): number {
  return fitSteps(context).length;
}

/** Fingerprint of everything a fit report depends on. */
export function fitKey(input: FitInput): string {
  return JSON.stringify([
    'check-fit',
    extractionKey(input.capture, modelChoiceKey(input.models['job-analyzer.extract'])),
    modelChoiceKey(input.models['job-analyzer.match']),
    modelChoiceKey(input.models['job-analyzer.criteria']),
    aboutMeFacts(input.context.aboutMe),
    withoutTitles(checkedContext(input.context).criteria),
    input.skillInstruction.trim(),
  ]);
}

/**
 * Extraction → eligibility check → criteria check → matching, each stage taken from its cache when
 * already done. The eligibility check runs on the criteria model. A failed condition skips the
 * criteria check and matching; a failed dealbreaker skips matching, the longest answer.
 */
export async function checkFit(
  generateFor: (choice: ModelChoice) => Generate,
  stages: FitStages,
  input: FitInput,
  signal: AbortSignal,
  setProgress: (progress: FitProgress) => void,
): Promise<FitReport> {
  const { capture, models } = input;
  const context = checkedContext(input.context);
  const extract = models['job-analyzer.extract'];
  const match = models['job-analyzer.match'];
  const criteria = models['job-analyzer.criteria'];
  const options = { skillInstruction: input.skillInstruction };
  const facts = aboutMeFacts(context.aboutMe);
  const steps = fitSteps(context).map((name) => ({ name, model: models[STEP_MODEL[name]] }));
  let step = 0;
  const report = (index: number, detail: string) => {
    const current = steps[index];
    if (current === undefined) return;
    const model = input.describeModel ? ` · ${input.describeModel(current.model)}` : '';
    setProgress({ step: index, steps: steps.length, text: `${current.name}${detail}${model}` });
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

  let eligibility: EligibilityCheck[] = [];
  if (facts.length > 0) {
    next();
    if (eligibilityRefs(extraction).length > 0) {
      eligibility = await metered('eligibility', criteria, (generate) =>
        stages.eligibility.getOrCompute(eligibilityKey(extraction, facts, modelChoiceKey(criteria), options), () =>
          checkEligibility(generate, extraction, facts, criteria.model, signal, options),
        ),
      );
    }
  }
  const ruledOut = eligibility.some((check) => check.status === 'fails');

  let criteriaResults: CriterionResult[] = context.criteria.map((_, index) => ({
    id: `c${index + 1}`,
    status: 'not_checked',
    sources: [],
    quote: '',
    reason: '',
  }));
  if (context.criteria.length > 0 && !ruledOut) {
    const checked = withoutTitles(context.criteria);
    // Reported per criterion below.
    step += 1;
    criteriaResults = await metered('criteria', criteria, (generate) =>
      stages.criteria.getOrCompute(criteriaKey(extraction, checked, facts, modelChoiceKey(criteria), options), () =>
        checkCriteria(generate, extraction, checked, facts, criteria.model, signal, options, (current, total) =>
          stepDetail(`${current}/${total}`),
        ),
      ),
    );
  }
  const verdict = fitVerdict(eligibility, context.criteria, criteriaResults);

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
    eligibility,
    matches,
    matchSkipped,
    score: matches === null ? null : fitScore(extraction.requirements, matches),
    criteria: context.criteria,
    criteriaResults,
    verdict,
    usage,
  };
}
