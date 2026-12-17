import type { ReactNode } from 'react';
import type { JobExtraction } from '@sabiobra/job-analyzer';
import type { PageCapture } from '@sabiobra/contracts';
import { jobSubject, subjectLine } from '@/utils/result-subject';
import type { RunProgress } from '@/utils/run-progress';

/** The colour of a step's dot: what it says, never an alarm (docs/design/side-panel.md). */
export type Mark = 'fits' | 'check' | 'not-fit' | 'cue' | 'idle';

/** One step of the result on the thin line; the last step has no line below its dot. */
export function TimelineStep(props: { mark: Mark; title: ReactNode; last?: boolean; busy?: boolean; children?: ReactNode }) {
  const { mark, title, last = false, busy = false, children } = props;
  return (
    <div className="step">
      <div className="rail" aria-hidden="true">
        <span className={`dot dot-${mark}${busy ? ' dot-busy' : ''}`} />
        {!last && <span className="rail-line" />}
      </div>
      <div className="step-body">
        <h3 className="step-title">{title}</h3>
        {children}
      </div>
    </div>
  );
}

/**
 * A running skill: a ring that fills by the steps done, with a short arc running around its empty
 * part while the current step works, and what the step does next to it.
 */
export function RunStatus(props: { progress: RunProgress | null; children: ReactNode }) {
  const { progress, children } = props;
  return (
    <div className="run">
      {progress !== null && <ProgressRing done={progress.done} total={progress.total} />}
      <p className="note" role="status">
        {progress !== null && (
          <span className="visually-hidden">
            Step {progress.done + 1} of {progress.total}:{' '}
          </span>
        )}
        {children}
      </p>
    </div>
  );
}

function ProgressRing(props: { done: number; total: number }) {
  const { done, total } = props;
  const filled = total === 0 ? 0 : (done / total) * 100;
  return (
    <svg className="run-ring" width="44" height="44" viewBox="0 0 44 44" aria-hidden="true">
      <circle className="run-track" cx="22" cy="22" r="18" />
      <circle className="run-spin" cx="22" cy="22" r="18" pathLength={100} strokeDasharray="14 86" />
      <circle
        className="run-fill"
        cx="22"
        cy="22"
        r="18"
        pathLength={100}
        strokeDasharray="100 100"
        strokeDashoffset={100 - filled}
        transform="rotate(-90 22 22)"
        // A round cap would draw a dot at the top before any step is done.
        opacity={filled > 0 ? 1 : 0}
      />
      <text className="run-count" x="22" y="22" textAnchor="middle" dominantBaseline="central">
        {done}/{total}
      </text>
    </svg>
  );
}

/** "what · who" from the job, the what in bold; the page title when the job names neither. */
export function Subject(props: { extraction: JobExtraction; capture: PageCapture }) {
  const { what, who } = jobSubject(props.extraction);
  const lead = what ?? who;
  if (lead === null) {
    return <p className="subject">{subjectLine({ what: null, who: null }, props.capture.title) ?? 'Untitled page'}</p>;
  }
  return (
    <p className="subject">
      <strong>{lead}</strong>
      {what !== null && who !== null && ` · ${who}`}
    </p>
  );
}
