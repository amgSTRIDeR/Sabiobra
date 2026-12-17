import type { ReactNode } from 'react';
import { plainText, type CvDocument, type TextRun } from '@sabiobra/contracts';
import type { BlockChange, CvChanges } from '@sabiobra/cv-builder';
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
        <CvPreview document={document} changes={cv.changes} />
        <ChangesLegend changes={cv.changes} />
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

const CHANGE_TEXT: Record<BlockChange['kind'], string> = { added: 'Added', changed: 'Changed', moved: 'Moved' };

/** A block of the preview, highlighted when the tailoring changed it; a changed one shows its base text on hover. */
function Marked(props: { change: BlockChange | null; children: ReactNode }) {
  const { change, children } = props;
  if (change === null) return <p>{children}</p>;
  const title = change.kind === 'changed' ? `Was: ${change.before}` : CHANGE_TEXT[change.kind];
  return (
    <p className={`cv-mark cv-${change.kind}`} title={title}>
      <span className="visually-hidden">{CHANGE_TEXT[change.kind]}: </span>
      {children}
    </p>
  );
}

/** What the highlights mean, and what the preview cannot show: the lines taken out. */
function ChangesLegend(props: { changes: CvChanges }) {
  const kinds = new Set(props.changes.blocks.flat().flatMap((change) => (change === null ? [] : [change.kind])));
  if (props.changes.headline !== null) kinds.add('changed');
  const { removed } = props.changes;
  if (kinds.size === 0 && removed === 0) return null;
  return (
    <p className="cv-line cv-legend">
      {(['changed', 'added', 'moved'] as const)
        .filter((kind) => kinds.has(kind))
        .map((kind) => (
          <span key={kind} className={`cv-mark cv-${kind}`}>
            {CHANGE_TEXT[kind]}
          </span>
        ))}
      {removed > 0 && (
        <span>
          {removed} {removed === 1 ? 'line' : 'lines'} removed
        </span>
      )}
      {kinds.has('changed') && <span>Hover a changed line to see the original.</span>}
    </p>
  );
}

/** The tailored CV as text: headline and sections, with the changes marked; the contact lines are those of the base. */
function CvPreview(props: { document: CvDocument; changes: CvChanges }) {
  const { document, changes } = props;
  const { header, sections } = document;
  const headline = header.lines[0];
  return (
    <article className="cv-preview">
      <h4>{header.name}</h4>
      {headline && headline.every((run) => !run.link) && (
        <Marked change={changes.headline === null ? null : { kind: 'changed', before: changes.headline.before }}>
          <Runs runs={headline} />
        </Marked>
      )}
      {sections.map((section, sectionIndex) => (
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
            return (
              <Marked key={key} change={changes.blocks[sectionIndex]?.[index] ?? null}>
                {block.kind === 'bullet' && '• '}
                <Runs runs={block.runs} />
              </Marked>
            );
          })}
        </section>
      ))}
    </article>
  );
}
