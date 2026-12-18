import { modelChoiceKey, type ModelChoice, type PageCapture, type Skill } from '@sabiobra/contracts';
import type { ResultCache } from '@sabiobra/core';
import type { Generate, JobExtraction, Verdict } from '@sabiobra/job-analyzer';
import { TEXT_PROMPT_VERSION, type TextJob, type WrittenText, writeText } from '@sabiobra/text-writer';
import { skillPage } from './skill-page';
import { meter, type StageUsage } from './usage';

export interface TextRunInput {
  skill: Skill;
  extraction: JobExtraction;
  /** The page the job was read from; sent only while the skill reads it. */
  capture: PageCapture;
  /** About me with the skill's materials. */
  aboutMe: string;
  model: ModelChoice;
}

/** The text part of a skill run, as the side panel shows it. */
/** `factsOpen`: the skill lets the text say what the facts do not show ("Only what my CV and background support" off). */
export type TextResult =
  { status: 'written'; written: WrittenText; usage: StageUsage; factsOpen: boolean } | { status: 'skipped'; reason: string };

function textJob(extraction: JobExtraction): TextJob {
  return {
    title: extraction.title?.text ?? null,
    company: extraction.company?.text ?? null,
    requirements: extraction.requirements.map(({ text, importance }) => ({ text, importance })),
  };
}

/** Fingerprint of everything the text depends on. */
export function textKey(input: TextRunInput): string {
  return JSON.stringify([
    'text-writer.write',
    TEXT_PROMPT_VERSION,
    modelChoiceKey(input.model),
    textJob(input.extraction),
    input.aboutMe.trim(),
    input.skill.instruction.trim(),
    input.skill.rules.onlySupported,
    skillPage(input.skill, input.capture),
  ]);
}

/**
 * The key of a skill run that writes a text, known before the job is read: the key before it
 * stands for the page, the analysis and any CV, the rest for what the text adds to them.
 */
export function textRunKey(previousKey: string, run: Omit<TextRunInput, 'extraction' | 'capture'>): string {
  return JSON.stringify([
    previousKey,
    TEXT_PROMPT_VERSION,
    modelChoiceKey(run.model),
    run.aboutMe.trim(),
    run.skill.instruction.trim(),
    run.skill.stopWhenNotFit,
    run.skill.rules.onlySupported,
    run.skill.readPage,
  ]);
}

/** Why the skill writes no text for this job, or null when it does. */
export function textSkipReason(skill: Skill, verdict: Verdict | null): string | null {
  return skill.stopWhenNotFit && verdict === 'not_a_fit'
    ? 'No text written: the job is not a fit, and this skill stops then. Turn off "stop when not a fit" in the skill to write one anyway.'
    : null;
}

/** Writes the skill's text for the analysed job (PROJECT.md §10.4); it is only shown, never sent. */
export async function writeJobText(
  generate: Generate,
  cache: ResultCache<WrittenText>,
  input: TextRunInput,
  signal: AbortSignal,
): Promise<{ written: WrittenText; usage: StageUsage; factsOpen: boolean }> {
  const counter = meter('text', input.model, generate);
  const { value: written, reused } = await cache.getOrCompute(textKey(input), () =>
    writeText(
      counter.generate,
      {
        job: textJob(input.extraction),
        aboutMe: input.aboutMe,
        skillInstruction: input.skill.instruction,
        rules: input.skill.rules,
        page: skillPage(input.skill, input.capture),
      },
      input.model.model,
      signal,
    ),
  );
  return { written, usage: counter.usage({ reused }), factsOpen: !input.skill.rules.onlySupported };
}
