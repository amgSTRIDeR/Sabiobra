import { textPlaceholders } from '@sabiobra/text-writer';
import type { TextResult } from '@/utils/write-text';
import { TimelineStep } from './Timeline';
import { BasedOn, CopyButton, FactsOpenNote, PageQuotesNote, PlaceholderNote } from './WrittenParts';

/**
 * The text step: the written text in a field that grows with it, for the user to edit and copy
 * (PROJECT.md §10.4); nothing is sent. The edits are kept in `draft`, which is null until the first one.
 */
export function TextStep(props: {
  text: TextResult;
  draft: string | null;
  onDraft: (draft: string | null) => void;
  last: boolean;
}) {
  const { text, draft, onDraft, last } = props;
  if (text.status === 'skipped') {
    return (
      <TimelineStep mark="idle" title="Text" last={last}>
        <p className="note">{text.reason}</p>
      </TimelineStep>
    );
  }

  const { written } = text;
  const current = draft ?? written.text;
  const edited = draft !== null && draft !== written.text;
  const placeholders = textPlaceholders(current);

  return (
    <TimelineStep mark="cue" title="Text" last={last}>
      <section className="cv-result" aria-label="Written text">
        <p className="cv-meta">
          {current.length.toLocaleString('en-US')} {current.length === 1 ? 'character' : 'characters'}
          {edited && (
            <>
              {' · edited · '}
              <button type="button" className="link" onClick={() => onDraft(null)}>
                Use original
              </button>
            </>
          )}
        </p>
        <textarea
          className="text-field"
          aria-label="Text to copy"
          value={current}
          spellCheck
          onChange={(event) => onDraft(event.target.value)}
        />
        <CopyButton text={current} />
        <PlaceholderNote placeholders={placeholders} text="Fill in before sending: the text has no data for these." />
        <FactsOpenNote open={text.factsOpen} what="text" />
        <BasedOn facts={written.facts} />
        <PageQuotesNote quotes={written.pageQuotes} />
      </section>
    </TimelineStep>
  );
}
