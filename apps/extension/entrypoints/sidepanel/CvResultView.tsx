import { plainText, type CvDocument, type TextRun } from '@sabiobra/contracts';
import type { CvResult } from '@/utils/write-cv';

/** Above this, the CV may no longer fit the pages of the base CV. */
const LENGTH_WARNING = 0.1;

const PICKED_BY = {
  only: "the skill's only CV",
  overlap: 'most skills in common with the job',
  close: 'first of the CVs closest to the job; check that it is the right one',
  user: 'your choice',
} as const;

/**
 * The tailored CV of a skill run, read-only. The review with a diff against the base CV and the
 * PDF export come in the next steps (PROJECT.md §10.2).
 */
export function CvResultView(props: { cv: CvResult; busy: boolean; onChoose: (fileId: string) => void }) {
  const { cv, busy, onChoose } = props;
  if (cv.status === 'skipped') return <p role="note">{cv.reason}</p>;

  const { lengthChange, operations, document } = cv.tailored;
  const percent = Math.round(lengthChange * 100);
  return (
    <section aria-label="Tailored CV">
      <h2>Tailored CV</h2>
      <p>
        Based on <strong>{cv.fileName}</strong> ({PICKED_BY[cv.pickedBy]}).
      </p>
      {cv.choices.length > 1 && (
        <label>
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
      <p role={lengthChange > LENGTH_WARNING ? 'alert' : undefined}>
        {operations.length === 0 ? 'No changes: the CV already fits the job.' : `${operations.length} change(s).`} Length{' '}
        {percent >= 0 ? '+' : ''}
        {percent}% against the base CV
        {lengthChange > LENGTH_WARNING && ': it may no longer fit on the same pages. Shorten it in the review.'}
      </p>
      <CvPreview document={document} />
      <p>
        <small>Review with the changes marked and PDF export come in a next version.</small>
      </p>
    </section>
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
    <article>
      <h3>{header.name}</h3>
      {headline && headline.every((run) => !run.link) && (
        <p>
          <Runs runs={headline} />
        </p>
      )}
      {sections.map((section) => (
        <section key={section.heading}>
          <h4>{section.heading}</h4>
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
