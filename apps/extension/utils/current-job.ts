import type { TextJob } from '@sabiobra/text-writer';
import type { TabResult } from './analysis-cache';
import type { SettingsStorage } from './model-setting';
import { jobSubject, subjectLine } from './result-subject';

/**
 * The profile's last context (ADR 0011; PROJECT.md §10.6): the last job a skill read, with what the
 * skill made and the user's edits. Kept in `chrome.storage.local` with the profile's data, so it
 * outlives the browser session, until the user puts it away or another job is read. The page's text
 * is not kept (page snapshots are not stored): only where it was.
 */
export interface CurrentJob {
  version: 2;
  /** When it was read, ISO 8601: the panel shows its age. */
  savedAt: string;
  /** Names this result, so later edits reach the same job. */
  id: string;
  /** "title · company", or the page title when the job names neither. */
  label: string;
  /** The page the job was read from. */
  url: string;
  result: TabResult;
}

export const CURRENT_JOB_KEY = 'profile.lastContext';

export function currentJobOf(now: Date, result: TabResult): CurrentJob {
  const { extraction } = result.result.kind === 'fit' ? result.result.report : result.result;
  const label = subjectLine(jobSubject(extraction), result.capture.title) ?? result.capture.url;
  const capture = { ...result.capture, blocks: [], selectedBlockIds: [] };
  return {
    version: 2,
    savedAt: now.toISOString(),
    id: crypto.randomUUID(),
    label,
    url: result.capture.url,
    result: { ...result, capture, durationMs: null },
  };
}

/** Whether a result came from the stored context, whose page text is not kept: no block to show or reuse. */
export const pageTextKept = (result: TabResult): boolean => result.capture.blocks.length > 0;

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
 * The job, or null. It is the panel's own working record and is only shape-checked: a value that does
 * not look like a job, such as one from an older version, is dropped and the user reads the job again.
 */
export async function loadCurrentJob(storage: SettingsStorage): Promise<CurrentJob | null> {
  const stored = (await storage.get(CURRENT_JOB_KEY))[CURRENT_JOB_KEY];
  if (typeof stored !== 'object' || stored === null) return null;
  const job = stored as Partial<CurrentJob>;
  const fits =
    job.version === 2 &&
    typeof job.savedAt === 'string' &&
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

const MINUTE = 60_000;

/** How long ago the context was read, for its line in the panel. */
export function contextAge(savedAt: string, now: Date): string {
  const minutes = Math.floor((now.getTime() - new Date(savedAt).getTime()) / MINUTE);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? 'yesterday' : `${days} days ago`;
}
