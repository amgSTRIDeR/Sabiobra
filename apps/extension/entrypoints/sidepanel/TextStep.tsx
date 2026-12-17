import { useEffect, useState } from 'react';
import { textPlaceholders } from '@sabiobra/text-writer';
import type { TextResult } from '@/utils/write-text';
import { TimelineStep } from './Timeline';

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
  const [copy, setCopy] = useState<'idle' | 'copied' | 'failed'>('idle');

  useEffect(() => {
    if (copy !== 'copied') return;
    const timer = setTimeout(() => setCopy('idle'), 2000);
    return () => clearTimeout(timer);
  }, [copy]);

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

  const copyText = async () => {
    try {
      await navigator.clipboard.writeText(current);
      setCopy('copied');
    } catch (error) {
      // DevTools of this panel only; the text stays in the field.
      console.error(error);
      setCopy('failed');
    }
  };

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
        <button type="button" className="cv-download" disabled={current.trim() === ''} onClick={() => void copyText()}>
          <CopyIcon />
          {copy === 'copied' ? 'Copied' : 'Copy'}
        </button>
        {copy === 'failed' && (
          <p className="cv-note cv-note-check" role="alert">
            The text could not be copied. Select it in the field and copy it by hand.
          </p>
        )}
        {placeholders.length > 0 && (
          <div className="cv-note cv-note-check" role="note">
            Fill in before sending: the text has no data for these.
            <ul>
              {placeholders.map((name, index) => (
                // A placeholder can repeat.
                // biome-ignore lint/suspicious/noArrayIndexKey: the list is rebuilt from the text on every edit.
                <li key={index}>[[{name}]]</li>
              ))}
            </ul>
          </div>
        )}
        <div className="cv-note" role="note">
          {written.facts.length === 0 ? (
            'Based on no line of your background.'
          ) : (
            <>
              Based on:
              <ul>
                {written.facts.map((fact) => (
                  <li key={fact.id}>{fact.text}</li>
                ))}
              </ul>
            </>
          )}
        </div>
      </section>
    </TimelineStep>
  );
}

function CopyIcon() {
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
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15V6a2 2 0 0 1 2-2h9" />
    </svg>
  );
}
