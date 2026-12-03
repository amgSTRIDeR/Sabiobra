import { ResultCache, SingleTaskRunner } from '@sabiobra/core';
import type { JobExtraction } from '@sabiobra/job-analyzer';

export interface AnalysisMeta {
  tabId: number;
  scope: 'page' | 'selection';
  blockCount: number;
  /** `performance.now()` of this panel when the task started. */
  startedAt: number;
}

/**
 * One analysis at a time for the whole panel; it keeps running while the user switches tabs.
 * Results of this panel session are reused for an unchanged page.
 */
export const extractionRunner = new SingleTaskRunner<JobExtraction, AnalysisMeta>(new ResultCache<JobExtraction>(20));
