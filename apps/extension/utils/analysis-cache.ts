import type { PageCapture, Skill } from '@sabiobra/contracts';
import { ResultCache, SingleTaskRunner } from '@sabiobra/core';
import type { CvDraft, TailoredCv } from '@sabiobra/cv-builder';
import type { LetterDraft, WrittenLetter, WrittenText } from '@sabiobra/text-writer';
import type { CriterionResult, EligibilityCheck, JobExtraction, RequirementMatch } from '@sabiobra/job-analyzer';
import type { FitReport, FitStages } from './check-fit';
import type { RunProgress } from './run-progress';
import { TabResults } from './tab-results';
import type { StageUsage } from './usage';
import type { CvResult } from './write-cv';
import type { LetterResult } from './write-letter';
import type { TextResult } from './write-text';

/** The analysis of a skill run: the fit report, or the job's requirements without a profile. */
export type AnalysisResult =
  { kind: 'extraction'; extraction: JobExtraction; usage: StageUsage[] } | { kind: 'fit'; report: FitReport };

/** The analysis of a skill run, and its CV, cover letter and text when the skill writes them. */
export type PanelResult = AnalysisResult & { cv: CvResult | null; letter: LetterResult | null; text: TextResult | null };

export interface AnalysisMeta {
  tabId: number;
  kind: PanelResult['kind'];
  /** The skill that started the task, shown while it runs. */
  skillName: string;
  scope: 'page' | 'selection';
  /** What the skill reads: the whole page or the selection, read when the skill started. */
  capture: PageCapture;
  /** `performance.now()` of this panel when the task started. */
  startedAt: number;
}

/** Results of each stage in this panel session, shared by every skill. */
export const fitStages: FitStages = {
  extraction: new ResultCache<JobExtraction>(20),
  eligibility: new ResultCache<EligibilityCheck[]>(20),
  matches: new ResultCache<RequirementMatch[]>(20),
  criteria: new ResultCache<CriterionResult[]>(20),
};

/** Tailored CVs of this panel session. */
export const tailoredCvs = new ResultCache<TailoredCv>(20);

/** Texts written in this panel session. */
export const writtenTexts = new ResultCache<WrittenText>(20);

/** Cover letters written in this panel session. */
export const writtenLetters = new ResultCache<WrittenLetter>(20);

/**
 * One analysis at a time for the whole panel; it keeps running while the user switches tabs.
 * Finished results are reused for an unchanged page.
 */
export const analysisRunner = new SingleTaskRunner<PanelResult, AnalysisMeta, RunProgress>(new ResultCache<PanelResult>(20));

/** The result a tab showed last, shown again when the user comes back to the tab. */
export interface TabResult {
  /** Null for a run the panel joined, which any skill may have started. */
  skill: Skill | null;
  result: PanelResult;
  scope: AnalysisMeta['scope'];
  capture: PageCapture;
  /** The user's edits of the tailored CV; null until the first edit. */
  cvDraft: CvDraft | null;
  /** The user's edits of the written letter; null until the first edit. */
  letterDraft: LetterDraft | null;
  /** The user's edit of the written text; null while it is unchanged. */
  textDraft: string | null;
  /** Null when the result was reused from earlier in this session. */
  durationMs: number | null;
  /** The current job this result is (`CurrentJob.id`), so the user's edits reach it too. */
  jobId?: string;
}

export const tabResults = new TabResults<TabResult>();
