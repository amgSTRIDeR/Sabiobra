import {
  type DocumentLibrary,
  type FormCard,
  type LibraryFile,
  type LetterStyle,
  modelChoiceKey,
  type ModelChoice,
  type PageCapture,
  type Skill,
} from '@sabiobra/contracts';
import type { ResultCache } from '@sabiobra/core';
import type { Generate, JobExtraction, Verdict } from '@sabiobra/job-analyzer';
import { LETTER_PROMPT_VERSION, type LetterBase, type TextJob, type WrittenLetter, writeLetter } from '@sabiobra/text-writer';
import { cardHeader } from './letter-header';
import { skillPage } from './skill-page';
import { meter, type StageUsage } from './usage';

export interface LetterRunInput {
  skill: Skill;
  library: DocumentLibrary;
  extraction: JobExtraction;
  /** The page the job was read from; sent only while the skill reads it. */
  capture: PageCapture;
  /** About me with the skill's materials. */
  aboutMe: string;
  model: ModelChoice;
  /** The date of the run as YYYY-MM-DD, for a dated letter. */
  today: string;
  /** The form card, for the header of a letter without a PDF sample; null when it cannot be read. Never sent. */
  card: FormCard | null;
}

/** What the letter was written from, as the panel names it; the style of a PDF sample renders it. */
export type LetterSource =
  { kind: 'letter'; fileName: string; style: LetterStyle } | { kind: 'text'; fileName: string } | { kind: 'none' };

export type LetterOutcome = {
  status: 'written';
  source: LetterSource;
  written: WrittenLetter;
  /** The skill lets the letter say what the facts do not show ("Only what my CV and background support" off). */
  factsOpen: boolean;
};

/** The cover letter part of a skill run, as the side panel shows it. */
export type LetterResult = (LetterOutcome & { usage: StageUsage }) | { status: 'skipped'; reason: string };

type LetterFile = Extract<LibraryFile, { kind: 'letter' }>;

/**
 * What the skill writes its letter from (PROJECT.md §10.3): its first PDF letter; else its text
 * sample; else nothing. Without a PDF the header comes from the form card.
 */
function letterBase(skill: Skill, library: DocumentLibrary, card: FormCard | null): { base: LetterBase; source: LetterSource } {
  const files = skill.fileIds.map((id) => library.files.find((file) => file.id === id));
  const pdf = files.find((file): file is LetterFile => file?.kind === 'letter');
  if (pdf !== undefined) {
    return {
      base: { kind: 'letter', document: pdf.document },
      source: { kind: 'letter', fileName: pdf.fileName, style: pdf.style },
    };
  }
  const header = cardHeader(card);
  const text = library.files.find((file) => file.id === skill.letterTextId);
  if (text?.kind === 'text') {
    return { base: { kind: 'text', text: text.text, header }, source: { kind: 'text', fileName: text.fileName } };
  }
  return { base: { kind: 'none', header }, source: { kind: 'none' } };
}

function letterJob(extraction: JobExtraction): TextJob {
  return {
    title: extraction.title?.text ?? null,
    company: extraction.company?.text ?? null,
    requirements: extraction.requirements.map(({ text, importance }) => ({ text, importance })),
  };
}
/** Fingerprint of everything the letter depends on. */
export function letterKey(input: LetterRunInput): string {
  return JSON.stringify([
    'text-writer.letter',
    LETTER_PROMPT_VERSION,
    modelChoiceKey(input.model),
    letterBase(input.skill, input.library, input.card).base,
    letterJob(input.extraction),
    input.aboutMe.trim(),
    input.today,
    input.skill.instruction.trim(),
    input.skill.rules.onlySupported,
    input.skill.rules.keepLength,
    skillPage(input.skill, input.capture),
  ]);
}

/**
 * The key of a skill run that writes a letter, known before the job is read: the key before it
 * stands for the page, the analysis and any CV, the rest for what the letter adds to them.
 */
export function letterRunKey(previousKey: string, run: Omit<LetterRunInput, 'extraction' | 'capture'>): string {
  return JSON.stringify([
    previousKey,
    LETTER_PROMPT_VERSION,
    modelChoiceKey(run.model),
    letterBase(run.skill, run.library, run.card).base,
    run.aboutMe.trim(),
    run.today,
    run.skill.instruction.trim(),
    run.skill.stopWhenNotFit,
    run.skill.rules.onlySupported,
    run.skill.rules.keepLength,
    run.skill.readPage,
  ]);
}

/** Why the skill writes no letter for this job, or null when it does. */
export function letterSkipReason(skill: Skill, verdict: Verdict | null): string | null {
  return skill.stopWhenNotFit && verdict === 'not_a_fit'
    ? 'No cover letter written: the job is not a fit, and this skill stops then. Turn off "stop when not a fit" in the skill to write one anyway.'
    : null;
}

/**
 * Writes the skill's cover letter for the analysed job from its PDF letter, its text sample or nothing (PROJECT.md
 * §10.3); the body is written anew. It is only shown, never sent.
 */
export async function writeJobLetter(
  generate: Generate,
  cache: ResultCache<WrittenLetter>,
  input: LetterRunInput,
  signal: AbortSignal,
): Promise<{ outcome: LetterOutcome; usage: StageUsage }> {
  const { base, source } = letterBase(input.skill, input.library, input.card);
  const counter = meter('letter', input.model, generate);
  const { value: written, reused } = await cache.getOrCompute(letterKey(input), () =>
    writeLetter(
      counter.generate,
      {
        job: letterJob(input.extraction),
        aboutMe: input.aboutMe,
        base,
        today: input.today,
        skillInstruction: input.skill.instruction,
        rules: input.skill.rules,
        page: skillPage(input.skill, input.capture),
      },
      input.model.model,
      signal,
    ),
  );
  return {
    outcome: {
      status: 'written',
      source,
      written,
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
