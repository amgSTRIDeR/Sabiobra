import { modelChoiceKey, type DocumentLibrary, type LibraryFile, type ModelChoice, type Skill } from '@sabiobra/contracts';
import type { ResultCache } from '@sabiobra/core';
import {
  cvChanges,
  fixedFactViolations,
  pickBaseCv,
  TAILOR_PROMPT_VERSION,
  tailorCv,
  withHeadline,
  type CvChanges,
  type TailoredCv,
  type TailorJob,
} from '@sabiobra/cv-builder';
import type { Generate, JobExtraction, Verdict } from '@sabiobra/job-analyzer';
import { meter, type StageUsage } from './usage';

export interface CvInput {
  skill: Skill;
  library: DocumentLibrary;
  extraction: JobExtraction;
  aboutMe: string;
  model: ModelChoice;
  /** The CV the user chose; null to pick by skill overlap. */
  fileId: string | null;
}

export type CvOutcome = {
  status: 'written';
  fileId: string;
  fileName: string;
  /** The skill's CVs, in the skill's order, for the user to choose another. */
  choices: { id: string; fileName: string }[];
  pickedBy: 'only' | 'overlap' | 'close' | 'user';
  tailored: TailoredCv;
  /** What the tailoring changed against the base CV, block by block. */
  changes: CvChanges;
  /** Fixed facts the tailored CV changed against the base. */
  violations: string[];
  /** Whether a changed fact blocks the download: the skill keeps "Keep the facts of my CV" on (ADR 0007). */
  factsLocked: boolean;
  /** The base CV, which the user's edits are checked against. */
  base: CvFile['document'];
  /** The design of the base CV, to render the tailored one in. */
  style: CvFile['style'];
  /** The skill puts the job title as the headline, but the base CV has no headline line for it. */
  headlineMissing?: boolean;
};

/** The CV part of a skill run, as the side panel shows it. */
export type CvResult = (CvOutcome & { usage: StageUsage }) | { status: 'skipped'; reason: string };

type CvFile = Extract<LibraryFile, { kind: 'cv' }>;

/** The skill's CVs in the skill's order; letters and deleted files are left out. */
function skillCvs(skill: Skill, library: DocumentLibrary): CvFile[] {
  return skill.fileIds.flatMap((id) => {
    const file = library.files.find((candidate) => candidate.id === id);
    return file?.kind === 'cv' ? [file] : [];
  });
}

function tailorJob(extraction: JobExtraction): TailorJob {
  return {
    title: extraction.title?.text ?? null,
    company: extraction.company?.text ?? null,
    requirements: extraction.requirements.map(({ text, importance, category }) => ({ text, importance, category })),
  };
}

/** Fingerprint of everything the tailored CV depends on, the skill's CVs included. */
export function cvKey(input: CvInput): string {
  return JSON.stringify([
    'cv-builder.tailor',
    TAILOR_PROMPT_VERSION,
    modelChoiceKey(input.model),
    input.fileId,
    skillCvs(input.skill, input.library).map((file) => [file.id, file.document]),
    tailorJob(input.extraction),
    input.aboutMe.trim(),
    input.skill.instruction.trim(),
    input.skill.rules,
    input.skill.headlineFromJob === true,
  ]);
}

/**
 * The key of a skill run that writes a CV, known before the job is read: the analysis key stands
 * for the page and the analysis, the rest for what the CV adds to them.
 */
export function cvRunKey(analysisKey: string, run: Omit<CvInput, 'extraction'>): string {
  return JSON.stringify([
    analysisKey,
    TAILOR_PROMPT_VERSION,
    modelChoiceKey(run.model),
    run.fileId,
    skillCvs(run.skill, run.library).map((file) => [file.id, file.document]),
    run.aboutMe.trim(),
    run.skill.instruction.trim(),
    run.skill.stopWhenNotFit,
    run.skill.rules,
    run.skill.headlineFromJob === true,
  ]);
}

/** Why the skill writes no CV for this job, or null when it does. */
export function cvSkipReason(skill: Skill, verdict: Verdict | null): string | null {
  return skill.stopWhenNotFit && verdict === 'not_a_fit'
    ? 'No CV written: the job is not a fit, and this skill stops then. Turn off "stop when not a fit" in the skill to write one anyway.'
    : null;
}

/**
 * Picks the base CV among the skill's CVs (code only: with no clear winner, the first of the close
 * ones, which the user can change) and tailors it to the job (PROJECT.md §10.2).
 */
export async function writeCv(
  generate: Generate,
  cache: ResultCache<TailoredCv>,
  input: CvInput,
  signal: AbortSignal,
): Promise<{ outcome: CvOutcome; usage: StageUsage }> {
  const cvs = skillCvs(input.skill, input.library);
  const { requirements } = tailorJob(input.extraction);
  let base: CvFile | undefined;
  let pickedBy: CvOutcome['pickedBy'];
  if (input.fileId !== null) {
    base = cvs.find((file) => file.id === input.fileId);
    if (base === undefined) throw new Error('The chosen file is not a CV of this skill');
    pickedBy = 'user';
  } else {
    const pick = pickBaseCv(cvs, requirements);
    const fileId = pick.kind === 'clear' ? pick.fileId : pick.candidates[0];
    base = cvs.find((file) => file.id === fileId);
    pickedBy = cvs.length === 1 ? 'only' : pick.kind === 'clear' ? 'overlap' : 'close';
  }
  if (base === undefined) throw new Error('No CV to tailor');

  const counter = meter('tailor', input.model, generate);
  const chosen = base;
  const { value: modelTailored, reused } = await cache.getOrCompute(cvKey(input), () =>
    tailorCv(
      counter.generate,
      {
        base: chosen.document,
        job: tailorJob(input.extraction),
        aboutMe: input.aboutMe,
        skillInstruction: input.skill.instruction,
        rules: input.skill.rules,
        headlineSet: input.skill.headlineFromJob === true,
      },
      input.model.model,
      signal,
    ),
  );
  // Set by code, after the cache, so the setting applies to a tailoring from earlier too.
  const title = input.extraction.title?.text.trim() ?? '';
  const titled =
    input.skill.headlineFromJob === true && title !== ''
      ? withHeadline(chosen.document, modelTailored, title, input.skill.rules)
      : undefined;
  const tailored = titled ?? modelTailored;
  return {
    outcome: {
      status: 'written',
      fileId: chosen.id,
      fileName: chosen.fileName,
      choices: cvs.map((file) => ({ id: file.id, fileName: file.fileName })),
      pickedBy,
      tailored,
      changes: cvChanges(chosen.document, tailored.operations, { fixedFacts: input.skill.rules.keepFacts }),
      violations: fixedFactViolations(chosen.document, tailored.document),
      factsLocked: input.skill.rules.keepFacts,
      base: chosen.document,
      style: chosen.style,
      ...(input.skill.headlineFromJob === true ? { headlineMissing: titled === null } : {}),
    },
    usage: counter.usage({ reused }),
  };
}
