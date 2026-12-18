/** How far a skill run is: the steps done, all its steps, and what the running step does. */
export interface RunProgress {
  done: number;
  total: number;
  text: string;
}

/** The steps of a run: reading the page, the steps of the analysis, then the CV, the letter and the text when the skill writes them. */
export interface RunPlan {
  analysisSteps: number;
  cv: boolean;
  letter: boolean;
  text: boolean;
}

export type RunPhase =
  | { phase: 'read' }
  | { phase: 'analysis'; step: number; text: string }
  | { phase: 'cv'; text: string }
  | { phase: 'letter'; text: string }
  | { phase: 'text'; text: string };

/** The progress of a run at a phase; the step that runs is never counted as done. */
export function runProgress(plan: RunPlan, at: RunPhase): RunProgress {
  const cv = plan.cv ? 1 : 0;
  const letter = plan.letter ? 1 : 0;
  const total = 1 + plan.analysisSteps + cv + letter + (plan.text ? 1 : 0);
  const cap = (done: number) => Math.min(done, total - 1);
  switch (at.phase) {
    case 'read':
      return { done: 0, total, text: 'reading the page' };
    case 'analysis':
      return { done: cap(1 + Math.min(at.step, plan.analysisSteps - 1)), total, text: at.text };
    case 'cv':
      return { done: cap(1 + plan.analysisSteps), total, text: at.text };
    case 'letter':
      return { done: cap(1 + plan.analysisSteps + cv), total, text: at.text };
    case 'text':
      return { done: cap(1 + plan.analysisSteps + cv + letter), total, text: at.text };
  }
}
