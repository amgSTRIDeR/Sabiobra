import { plainText, type CvBlock, type CvDocument, type TextRun } from '@sabiobra/contracts';
import type { BlockChange, CvChanges } from '@sabiobra/cv-builder';
import { useState, type ReactNode } from 'react';
import { tailoredFileName } from '@/utils/cv-file-name';
import type { CvOutcome, CvResult } from '@/utils/write-cv';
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
 * The CV step: the tailored CV on the lime card with its changes marked, and its PDF in the design of
 * the base CV. Accepting or rejecting each change comes in a next step (PROJECT.md §10.2).
 */
export function CvStep(props: {
  cv: CvResult;
  /** The hiring company, for the file name; null when the job does not name it. */
  company: string | null;
  busy: boolean;
  onChoose: (fileId: string) => void;
  last: boolean;
}) {
  const { cv, company, busy, onChoose, last } = props;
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
        <DownloadPdf cv={cv} company={company} />
        <p className="cv-line">
          Based on <strong>{cv.fileName}</strong> ({PICKED_BY[cv.pickedBy]}). Length {percent >= 0 ? '+' : ''}
          {percent}% against it
          {lengthChange > LENGTH_WARNING && ': it may no longer fit on the same pages.'}
        </p>
        {cv.choices.length > 1 && (
          <label className="cv-line cv-choose">
            Tailor another CV
            <select value={cv.fileId} disabled={busy} onChange={(event) => onChoose(event.target.value)}>
              {cv.choices.map((choice) => (
                <option key={choice.id} value={choice.id}>
                  {choice.fileName}
                </option>
              ))}
            </select>
          </label>
        )}
        <p className="cv-line">Accepting or rejecting each change comes in a next version.</p>
      </section>
    </TimelineStep>
  );
}

/**
 * Renders the tailored CV in the base CV's design and saves it. Blocked when the fixed-fact check
 * found a change while the skill keeps the facts (PROJECT.md §10.2, ADR 0007); the renderer loads on
 * the first click.
 */
function DownloadPdf(props: { cv: CvOutcome; company: string | null }) {
  const { cv, company } = props;
  const [state, setState] = useState<{ status: 'idle' | 'rendering' } | { status: 'failed'; message: string }>({
    status: 'idle',
  });
  const blocked = cv.factsLocked && cv.violations.length > 0;

  const download = async () => {
    setState({ status: 'rendering' });
    try {
      const [{ renderDocument }, { loadFonts }] = await Promise.all([
        import('@sabiobra/documents'),
        import('@sabiobra/documents/browser'),
      ]);
      const pdf = await renderDocument(cv.tailored.document, cv.style, await loadFonts());
      const url = URL.createObjectURL(new Blob([new Uint8Array(pdf)], { type: 'application/pdf' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = tailoredFileName(cv.fileName, company);
      link.click();
      // The download has started by then; the URL is not needed after that.
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setState({ status: 'idle' });
    } catch (error) {
      // DevTools of this panel only; the CV stays in the panel.
      console.error(error);
      setState({
        status: 'failed',
        message: 'The PDF could not be made. Try again; if it fails again, check the base CV in settings.',
      });
    }
  };

  return (
    <>
      <button
        type="button"
        className="cv-download"
        disabled={blocked || state.status === 'rendering'}
        onClick={() => void download()}
      >
        <DownloadIcon />
        {state.status === 'rendering' ? 'Preparing the PDF…' : 'Download PDF'}
      </button>
      {blocked && (
        <div className="cv-line" role="note">
          Download is off: the tailored CV changed facts that must stay as in the base CV.
          <ul>
            {cv.violations.map((violation) => (
              <li key={violation}>{violation}</li>
            ))}
          </ul>
        </div>
      )}
      {!cv.factsLocked && cv.violations.length > 0 && (
        <div className="cv-line" role="note">
          Facts differ from the base CV: this skill lets the CV change them.
          <ul>
            {cv.violations.map((violation) => (
              <li key={violation}>{violation}</li>
            ))}
          </ul>
        </div>
      )}
      {state.status === 'failed' && (
        <p className="cv-line" role="alert">
          {state.message}
        </p>
      )}
    </>
  );
}

function DownloadIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />
    </svg>
  );
}

function Runs(props: { runs: readonly TextRun[] }) {
  // Runs never move within a block, so their position is a stable key.
  return props.runs.map((run, index) => {
    const key = index;
    return run.bold ? <strong key={key}>{run.text}</strong> : <span key={key}>{run.text}</span>;
  });
}

const CHANGE_TEXT: Record<BlockChange['kind'], string> = { added: 'Added', changed: 'Changed', moved: 'Moved', edited: 'Edited' };

/** A base line as plain text: an entry as its title and dates. */
function blockText(block: CvBlock): string {
  if (block.kind !== 'entry') return plainText(block.runs);
  return block.dates.length > 0 ? `${plainText(block.title)} | ${plainText(block.dates)}` : plainText(block.title);
}

/** A block of the preview, highlighted when the tailoring changed it; a changed one shows its base text on hover. */
function Marked(props: { change: BlockChange | null; children: ReactNode }) {
  const { change, children } = props;
  if (change === null) return <p>{children}</p>;
  const title = change.kind === 'changed' ? `Was: ${blockText(change.original)}` : CHANGE_TEXT[change.kind];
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
        <Marked
          change={
            changes.headline === null
              ? null
              : { kind: 'changed', original: { kind: 'paragraph', runs: changes.headline.original } }
          }
        >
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
              // An entry changes only when the skill keeps "Keep the facts of my CV" off (ADR 0007).
              return (
                <Marked key={key} change={changes.blocks[sectionIndex]?.[index] ?? null}>
                  <strong>{plainText(block.title)}</strong>
                  {block.dates.length > 0 && ` · ${plainText(block.dates)}`}
                </Marked>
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
