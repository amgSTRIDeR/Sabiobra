import type { ReactNode } from 'react';
import type { JobExtraction } from '@sabiobra/job-analyzer';
import type { PageCapture } from '@sabiobra/contracts';
import { jobSubject, subjectLine } from '@/utils/result-subject';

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
        {busy && <span className="progress" aria-hidden="true" />}
        {children}
      </div>
    </div>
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
