import { useEffect, useState } from 'react';
import type { PageQuote, TextFact } from '@sabiobra/text-writer';

/** Copies a text the user prepared to the clipboard; nothing is sent. Says so when the copy fails. */
export function CopyButton(props: { text: string; label?: string }) {
  const { text, label = 'Copy' } = props;
  const [copy, setCopy] = useState<'idle' | 'copied' | 'failed'>('idle');

  useEffect(() => {
    if (copy !== 'copied') return;
    const timer = setTimeout(() => setCopy('idle'), 2000);
    return () => clearTimeout(timer);
  }, [copy]);

  const copyText = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopy('copied');
    } catch (error) {
      // DevTools of this panel only; the text stays in the panel.
      console.error(error);
      setCopy('failed');
    }
  };

  return (
    <>
      <button type="button" className="cv-download" disabled={text.trim() === ''} onClick={() => void copyText()}>
        <CopyIcon />
        {copy === 'copied' ? 'Copied' : label}
      </button>
      {copy === 'failed' && (
        <p className="cv-note cv-note-check" role="alert">
          The text could not be copied. Select it and copy it by hand.
        </p>
      )}
    </>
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

/** The `[[…]]` still in a text or letter: a note, never a block (the user's choice, decided 2026-12-17). */
export function PlaceholderNote(props: { placeholders: readonly string[]; text: string }) {
  if (props.placeholders.length === 0) return null;
  return (
    <div className="cv-note cv-note-check" role="note">
      {props.text}
      <ul>
        {props.placeholders.map((name, index) => (
          // A placeholder can repeat.
          // biome-ignore lint/suspicious/noArrayIndexKey: the list is rebuilt from the text on every edit.
          <li key={index}>[[{name}]]</li>
        ))}
      </ul>
    </div>
  );
}

/** The lines of the user's background a text or letter cites. */
export function BasedOn(props: { facts: readonly TextFact[] }) {
  return (
    <div className="cv-note" role="note">
      {props.facts.length === 0 ? (
        'Based on no line of your background.'
      ) : (
        <>
          Based on:
          <ul>
            {props.facts.map((fact) => (
              <li key={fact.id}>{fact.text}</li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

/** The skill turned off "Only what my CV and background support": the writing may claim more than the facts (ADR 0007). */
export function FactsOpenNote(props: { open: boolean; what: string }) {
  if (!props.open) return null;
  return (
    <p className="cv-note cv-note-check" role="note">
      This skill lets the {props.what} say what your background does not show, such as a reason to join. Check it before you send
      it.
    </p>
  );
}

/**
 * What the writing took from the job page: the quotes code found on it, to check that the use of
 * them is fair (PROJECT.md §10.3). Nothing when the skill did not read the page or used nothing.
 */
export function PageQuotesNote(props: { quotes: readonly PageQuote[] }) {
  if (props.quotes.length === 0) return null;
  return (
    <div className="cv-note cv-note-check" role="note">
      From the page — check:
      <ul>
        {props.quotes.map((quote) => (
          <li key={`${quote.blockId}\n${quote.quote}`}>“{quote.quote}”</li>
        ))}
      </ul>
    </div>
  );
}
