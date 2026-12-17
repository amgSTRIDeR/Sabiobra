import { plainText, type CvDocument, type TextRun } from '@sabiobra/contracts';
import type { CvResult } from '@/utils/write-cv';
import { TimelineStep } from './Timeline';

/** Above this, the CV may no longer fit the pages of the base CV. */
const LENGTH_WARNING = 0.1;

const PICKED_BY = {
  only: "the skill's only CV",
  overlap: 'most skills in common with the job',
  close: 'first of the CVs closest to the job; check that it is the right one',
  user: 'your choice',
} as const;

/**
 * The CV step: the tailored CV on the lime card, read-only. The review with a diff against the base
 * CV and the PDF export come in the next steps (PROJECT.md §10.2).
 */
export function CvStep(props: { cv: CvResult; busy: boolean; onChoose: (fileId: string) => void; last: boolean }) {
  const { cv, busy, onChoose, last } = props;
  if (cv.status === 'skipped') {
    return (
      <TimelineStep mark="idle" title="CV" last={last}>
        <p className="note">{cv.reason}</p>
      </TimelineStep>
    );
  }

  const { lengthChange, operations, document } = cv.tailored;
  const percent = Math.round(lengthChange * 100);
  return (
    <TimelineStep mark="cue" title="CV" last={last}>
      <section className="cv-card" aria-label="Tailored CV">
        <div className="cv-head">
          <span className="cv-title">Tailored CV</span>
          <span>
            {operations.length === 0 ? 'No changes' : `${operations.length} ${operations.length === 1 ? 'change' : 'changes'}`}
          </span>
        </div>
        <CvPreview document={document} />
        <p className="cv-line">
          Based on <strong>{cv.fileName}</strong> ({PICKED_BY[cv.pickedBy]}). Length {percent >= 0 ? '+' : ''}
          {percent}% against it
          {lengthChange > LENGTH_WARNING && ': it may no longer fit on the same pages.'}
        </p>
        {cv.choices.length > 1 && (
          <label className="cv-line">
            Tailor another CV:{' '}
            <select value={cv.fileId} disabled={busy} onChange={(event) => onChoose(event.target.value)}>
              {cv.choices.map((choice) => (
                <option key={choice.id} value={choice.id}>
                  {choice.fileName}
                </option>
              ))}
            </select>
          </label>
        )}
        <p className="cv-line">PDF download and a review with the changes marked come in a next version.</p>
      </section>
    </TimelineStep>
  );
}

function Runs(props: { runs: readonly TextRun[] }) {
  // Runs never move within a block, so their position is a stable key.
  return props.runs.map((run, index) => {
    const key = index;
    return run.bold ? <strong key={key}>{run.text}</strong> : <span key={key}>{run.text}</span>;
  });
}

/** The tailored CV as text: headline and sections; the contact lines are those of the base. */
function CvPreview(props: { document: CvDocument }) {
  const { header, sections } = props.document;
  const headline = header.lines[0];
  return (
    <article className="cv-preview">
      <h4>{header.name}</h4>
      {headline && headline.every((run) => !run.link) && (
        <p>
          <Runs runs={headline} />
        </p>
      )}
      {sections.map((section) => (
        <section key={section.heading}>
          <h5>{section.heading}</h5>
          {section.blocks.map((block, index) => {
            // A read-only preview, rendered anew for each result: the position is the key.
            const key = index;
            if (block.kind === 'entry') {
              return (
                <p key={key}>
                  <strong>{plainText(block.title)}</strong>
                  {block.dates.length > 0 && ` · ${plainText(block.dates)}`}
                </p>
              );
            }
            return block.kind === 'bullet' ? (
              <p key={key}>
                • <Runs runs={block.runs} />
              </p>
            ) : (
              <p key={key}>
                <Runs runs={block.runs} />
              </p>
            );
          })}
        </section>
      ))}
    </article>
  );
}
