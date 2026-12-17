import { modelChoiceKey, type DocumentLibrary, type LibraryFile, type ModelChoice, type Skill } from '@sabiobra/contracts';
import type { ResultCache } from '@sabiobra/core';
import type { Generate, JobExtraction, Verdict } from '@sabiobra/job-analyzer';
import { LETTER_PROMPT_VERSION, type TextJob, type WrittenLetter, writeLetter } from '@sabiobra/text-writer';
import { meter, type StageUsage } from './usage';

export interface LetterRunInput {
  skill: Skill;
  library: DocumentLibrary;
  extraction: JobExtraction;
  /** About me with the skill's materials. */
  aboutMe: string;
  model: ModelChoice;
  /** The date of the run as YYYY-MM-DD, for a dated letter. */
  today: string;
}

type LetterFile = Extract<LibraryFile, { kind: 'letter' }>;

export type LetterOutcome = {
  status: 'written';
  fileId: string;
  fileName: string;
  written: WrittenLetter;
  /** The design of the sample letter, to render the written one in. */
  style: LetterFile['style'];
  /** The skill lets the letter say what the facts do not show ("Only what my CV and background support" off). */
  factsOpen: boolean;
};

/** The cover letter part of a skill run, as the side panel shows it. */
export type LetterResult = (LetterOutcome & { usage: StageUsage }) | { status: 'skipped'; reason: string };

/** The skill's first letter, the sample the cover letter is written from; undefined when it has none. */
function sampleLetter(skill: Skill, library: DocumentLibrary): LetterFile | undefined {
  for (const id of skill.fileIds) {
    const file = library.files.find((candidate) => candidate.id === id);
    if (file?.kind === 'letter') return file;
  }
  return undefined;
}

function letterJob(extraction: JobExtraction): TextJob {
  return {
    title: extraction.title?.text ?? null,
    company: extraction.company?.text ?? null,
    requirements: extraction.requirements.map(({ text, importance }) => ({ text, importance })),
  };
}

function sampleKey(skill: Skill, library: DocumentLibrary) {
  const sample = sampleLetter(skill, library);
  return sample === undefined ? null : [sample.id, sample.document];
}

/** Fingerprint of everything the letter depends on. */
export function letterKey(input: LetterRunInput): string {
  return JSON.stringify([
    'text-writer.letter',
    LETTER_PROMPT_VERSION,
    modelChoiceKey(input.model),
    sampleKey(input.skill, input.library),
    letterJob(input.extraction),
    input.aboutMe.trim(),
    input.today,
    input.skill.instruction.trim(),
    input.skill.rules.onlySupported,
    input.skill.rules.keepLength,
  ]);
}

/**
 * The key of a skill run that writes a letter, known before the job is read: the key before it
 * stands for the page, the analysis and any CV, the rest for what the letter adds to them.
 */
export function letterRunKey(previousKey: string, run: Omit<LetterRunInput, 'extraction'>): string {
  return JSON.stringify([
    previousKey,
    LETTER_PROMPT_VERSION,
    modelChoiceKey(run.model),
    sampleKey(run.skill, run.library),
    run.aboutMe.trim(),
    run.today,
    run.skill.instruction.trim(),
    run.skill.stopWhenNotFit,
    run.skill.rules.onlySupported,
    run.skill.rules.keepLength,
  ]);
}

/** Why the skill writes no letter for this job, or null when it does. */
export function letterSkipReason(skill: Skill, verdict: Verdict | null): string | null {
  return skill.stopWhenNotFit && verdict === 'not_a_fit'
    ? 'No cover letter written: the job is not a fit, and this skill stops then. Turn off "stop when not a fit" in the skill to write one anyway.'
    : null;
}

/**
 * Writes the skill's cover letter for the analysed job from its first sample letter (PROJECT.md
 * §10.3): the sample's header and design, the body written anew. It is only shown, never sent.
 */
export async function writeJobLetter(
  generate: Generate,
  cache: ResultCache<WrittenLetter>,
  input: LetterRunInput,
  signal: AbortSignal,
): Promise<{ outcome: LetterOutcome; usage: StageUsage }> {
  const sample = sampleLetter(input.skill, input.library);
  if (sample === undefined) throw new Error('The skill has no sample letter');
  const counter = meter('letter', input.model, generate);
  const { value: written, reused } = await cache.getOrCompute(letterKey(input), () =>
    writeLetter(
      counter.generate,
      {
        job: letterJob(input.extraction),
        aboutMe: input.aboutMe,
        sample: sample.document,
        today: input.today,
        skillInstruction: input.skill.instruction,
        rules: input.skill.rules,
      },
      input.model.model,
      signal,
    ),
  );
  return {
    outcome: {
      status: 'written',
      fileId: sample.id,
      fileName: sample.fileName,
      written,
      style: sample.style,
      factsOpen: !input.skill.rules.onlySupported,
    },
    usage: counter.usage({ reused }),
  };
}

/** The local calendar date as YYYY-MM-DD: the date the user would write on the letter. */
export function localDate(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
