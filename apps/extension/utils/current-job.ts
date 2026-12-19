import type { TextJob } from '@sabiobra/text-writer';
import type { TabResult } from './analysis-cache';
import type { SettingsStorage } from './model-setting';
import { jobSubject, subjectLine } from './result-subject';

/**
 * The job the user works on (PROJECT.md §10.6): the last one a skill read, with what the skill made
 * and the user's edits. Kept in `chrome.storage.session`, so it outlives a navigation to the
 * application form, another tab and a closed panel, until the browser closes or another job is read.
 */
export interface CurrentJob {
  version: 1;
  /** Names this result, so later edits reach the same job. */
  id: string;
  /** "title · company", or the page title when the job names neither. */
  label: string;
  /** The page the job was read from. */
  url: string;
  result: TabResult;
}

export const CURRENT_JOB_KEY = 'session.currentJob';

export function currentJobOf(result: TabResult): CurrentJob {
  const { extraction } = result.result.kind === 'fit' ? result.result.report : result.result;
  const label = subjectLine(jobSubject(extraction), result.capture.title) ?? result.capture.url;
  return { version: 1, id: crypto.randomUUID(), label, url: result.capture.url, result: { ...result, durationMs: null } };
}

/** The parts the skill made for the job, as the panel names them; skipped ones are left out. */
export function jobParts(job: CurrentJob): string[] {
  const { cv, letter, text } = job.result.result;
  return [
    ...(cv?.status === 'written' ? ['CV'] : []),
    ...(letter?.status === 'written' ? ['letter'] : []),
    ...(text?.status === 'written' ? ['text'] : []),
  ];
}

/**
 * The job, or null. Session storage is the panel's own and is only shape-checked: a value that does
 * not look like a job, such as one from an older version, is dropped and the user reads the job again.
 */
export async function loadCurrentJob(storage: SettingsStorage): Promise<CurrentJob | null> {
  const stored = (await storage.get(CURRENT_JOB_KEY))[CURRENT_JOB_KEY];
  if (typeof stored !== 'object' || stored === null) return null;
  const job = stored as Partial<CurrentJob>;
  const fits =
    job.version === 1 &&
    typeof job.id === 'string' &&
    typeof job.label === 'string' &&
    typeof job.url === 'string' &&
    typeof job.result === 'object' &&
    job.result !== null &&
    typeof job.result.result === 'object' &&
    typeof job.result.capture === 'object';
  return fits ? (job as CurrentJob) : null;
}

export async function saveCurrentJob(storage: SettingsStorage, job: CurrentJob | null): Promise<void> {
  await storage.set({ [CURRENT_JOB_KEY]: job });
}

/** Keeps the user's edits with the job they belong to; another job, or none, is left as it is. */
export async function updateCurrentJob(
  storage: SettingsStorage,
  id: string,
  change: (result: TabResult) => TabResult,
): Promise<void> {
  const job = await loadCurrentJob(storage);
  if (job === null || job.id !== id) return;
  await saveCurrentJob(storage, { ...job, result: change(job.result) });
}

/** What the form's answers may say about the job: its title, company and requirements. */
export function jobForForm(job: CurrentJob): TextJob {
  const { extraction } = job.result.result.kind === 'fit' ? job.result.result.report : job.result.result;
  return {
    title: extraction.title?.text ?? null,
    company: extraction.company?.text ?? null,
    requirements: extraction.requirements.map(({ text, importance }) => ({ text, importance })),
  };
}
