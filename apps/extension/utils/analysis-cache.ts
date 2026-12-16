import { ResultCache, SingleTaskRunner } from '@sabiobra/core';
import type { CriterionResult, EligibilityCheck, JobExtraction, RequirementMatch } from '@sabiobra/job-analyzer';
import type { FitReport, FitStages } from './check-fit';
import type { StageUsage } from './usage';

export type PanelResult =
  { kind: 'extraction'; extraction: JobExtraction; usage: StageUsage[] } | { kind: 'fit'; report: FitReport };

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

/**
 * One analysis at a time for the whole panel; it keeps running while the user switches tabs.
 * Finished results are reused for an unchanged page.
 */
export const analysisRunner = new SingleTaskRunner<PanelResult, AnalysisMeta>(new ResultCache<PanelResult>(20));
