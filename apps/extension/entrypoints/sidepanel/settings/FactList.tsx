import { useEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react';
import {
  type FactEdit,
  type FactFocus,
  factsFromText,
  insertText,
  mergeWithPrevious,
  removeFact,
  repeats,
  splitFact,
  textFromFacts,
} from '@/utils/fact-list';

/**
 * About me as a list of facts: each fact is a row of its own with a mark, growing as it wraps. Enter
 * starts the next fact, Shift+Enter stays in this one, Backspace at the start joins the fact before,
 * and a pasted text with several lines becomes several facts. Each fact has its own delete, and a
 * fact that repeats an earlier one says so, found by code. The value stays one text, a fact per
 * line, which is what the model cites (`aboutMeFacts`).
 */
export function FactList(props: { value: string; onChange: (value: string) => void; maxLength: number; placeholder: string }) {
  const { value, onChange, maxLength, placeholder } = props;
  const facts = factsFromText(value);
  const repeatOf = repeats(facts);
  const inputs = useRef<(HTMLTextAreaElement | null)[]>([]);
  const [focus, setFocus] = useState<FactFocus | null>(null);

  // The cursor goes where the edit says once the rows are drawn.
  useEffect(() => {
    if (focus === null) return;
    const input = inputs.current[focus.index];
    input?.focus();
    input?.setSelectionRange(focus.cursor, focus.cursor);
    setFocus(null);
  }, [focus]);

  const apply = (edit: FactEdit | null) => {
    if (edit === null) return;
    onChange(textFromFacts(edit.facts));
    setFocus(edit.focus);
  };

  const onKeyDown = (index: number) => (event: KeyboardEvent<HTMLTextAreaElement>) => {
    const { selectionStart, selectionEnd } = event.currentTarget;
    if (event.key === 'Enter') {
      event.preventDefault();
      // Shift+Enter keeps writing the same fact: it wraps by itself.
      if (!event.shiftKey) apply(splitFact(facts, index, selectionStart, selectionEnd));
    } else if (event.key === 'Backspace' && selectionStart === 0 && selectionEnd === 0 && index > 0) {
      event.preventDefault();
      apply(mergeWithPrevious(facts, index));
    } else if (event.key === 'ArrowUp' && selectionStart === 0 && index > 0) {
      event.preventDefault();
      setFocus({ index: index - 1, cursor: facts[index - 1]!.length });
    } else if (event.key === 'ArrowDown' && selectionEnd === facts[index]!.length && index < facts.length - 1) {
      event.preventDefault();
      setFocus({ index: index + 1, cursor: 0 });
    }
  };

  const onPaste = (index: number) => (event: ClipboardEvent<HTMLTextAreaElement>) => {
    event.preventDefault();
    const { selectionStart, selectionEnd } = event.currentTarget;
    apply(insertText(facts, index, selectionStart, selectionEnd, event.clipboardData.getData('text/plain'), maxLength));
  };

  const remove = (index: number) => {
    const next = removeFact(facts, index);
    onChange(textFromFacts(next));
    setFocus({ index: Math.min(index, next.length - 1), cursor: 0 });
  };

  const onType = (index: number, text: string) => {
    // A line break that came another way (drop, autocomplete) splits the fact as Enter would.
    const next = [...facts];
    next[index] = '';
    const edit = insertText(next, index, 0, 0, text, maxLength);
    if (edit !== null) onChange(textFromFacts(edit.facts));
  };

  return (
    <div className="fact-list">
      {facts.map((fact, index) => (
        // Facts have no identity of their own: the row is its position, and focus follows edits by position.
        // biome-ignore lint/suspicious/noArrayIndexKey: see above.
        <div key={index} className={repeatOf[index] == null ? 'fact-row' : 'fact-row fact-row-repeat'}>
          <span className={fact.trim() === '' ? 'fact-dot fact-dot-empty' : 'fact-dot'} aria-hidden="true" />
          <div className="fact-main">
            <textarea
              ref={(element) => {
                inputs.current[index] = element;
              }}
              className="fact-input"
              rows={1}
              aria-label={`Background, fact ${index + 1}`}
              value={fact}
              placeholder={facts.length === 1 ? placeholder : undefined}
              onKeyDown={onKeyDown(index)}
              onPaste={onPaste(index)}
              onChange={(event) => onType(index, event.target.value)}
            />
            {repeatOf[index] != null && (
              <small className="fact-repeat">
                Same as fact {(repeatOf[index] ?? 0) + 1} ·{' '}
                <button type="button" className="link" onClick={() => remove(index)}>
                  Delete this one
                </button>
              </small>
            )}
          </div>
          {(facts.length > 1 || fact !== '') && (
            <button
              type="button"
              className="quiet icon fact-remove"
              aria-label={`Delete fact ${index + 1}`}
              title="Delete"
              onClick={() => remove(index)}
            >
              ×
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
