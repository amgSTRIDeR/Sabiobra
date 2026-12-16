import { ResultCache, SingleTaskRunner } from '@sabiobra/core';
import type { TailoredCv } from '@sabiobra/cv-builder';
import type { CriterionResult, EligibilityCheck, JobExtraction, RequirementMatch } from '@sabiobra/job-analyzer';
import type { FitReport, FitStages } from './check-fit';
import type { StageUsage } from './usage';
import type { CvResult } from './write-cv';

/** The analysis of a skill run: the fit report, or the job's requirements without a profile. */
export type AnalysisResult =
  { kind: 'extraction'; extraction: JobExtraction; usage: StageUsage[] } | { kind: 'fit'; report: FitReport };

/** The analysis of a skill run, and its CV when the skill writes one. */
export type PanelResult = AnalysisResult & { cv: CvResult | null };

export interface AnalysisMeta {
  tabId: number;
  kind: PanelResult['kind'];
  /** The skill that started the task, shown while it runs. */
  skillName: string;
  scope: 'page' | 'selection';
  blockCount: number;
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

/**
 * One analysis at a time for the whole panel; it keeps running while the user switches tabs.
 * Finished results are reused for an unchanged page.
 */
export const analysisRunner = new SingleTaskRunner<PanelResult, AnalysisMeta>(new ResultCache<PanelResult>(20));
