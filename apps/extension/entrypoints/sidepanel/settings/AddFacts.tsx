import { useRef, useState } from 'react';
import { factsFromText, factsToAdd, textFromFacts, textFromMarkdown } from '@/utils/fact-list';

/** A text file larger than this is surely not a list of facts. */
const MAX_FILE_BYTES = 200_000;

/**
 * Background → Add from text or from a file: the text is shown before it is added, a fact per line,
 * with what is already in the background left out (found by code). A .txt or .md file is read here
 * into the same box; nothing is sent anywhere.
 */
export function AddFacts(props: { value: string; maxLength: number; onChange: (value: string) => void }) {
  const { value, maxLength, onChange } = props;
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);

  const kept = factsFromText(value).filter((fact) => fact.trim() !== '');
  const { add, known } = factsToAdd(kept, text ?? '');
  const next = textFromFacts([...kept, ...add]);
  const over = next.length - maxLength;

  const load = async (picked: File) => {
    setError(null);
    if (picked.size > MAX_FILE_BYTES) {
      setError(`${picked.name} is too large for a list of facts.`);
      return;
    }
    const content = await picked.text();
    setText(/\.(md|markdown)$/i.test(picked.name) ? textFromMarkdown(content) : content);
  };

  return (
    <>
      <div className="actions fact-tools">
        <button type="button" onClick={() => setText((current) => current ?? '')} aria-expanded={text !== null}>
          Add from text
        </button>
        <button type="button" onClick={() => file.current?.click()}>
          Add from file
        </button>
        <input
          ref={file}
          type="file"
          hidden
          accept="text/plain,.txt,text/markdown,.md,.markdown"
          onChange={(event) => {
            const picked = event.target.files?.[0];
            event.target.value = '';
            if (picked) void load(picked).catch(() => setError(`${picked.name} could not be read.`));
          }}
        />
      </div>
      {error && <p role="alert">{error}</p>}
      {text !== null && (
        <div className="add-facts">
          <label className="file-pick" htmlFor="add-facts-text">
            Facts to add, a line each
          </label>
          <textarea
            id="add-facts-text"
            className="auto-grow"
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder={'Scrum Master certified (PSM I)\nBuilt a test platform used by 40 engineers'}
          />
          <small role="status">
            {add.length === 0 ? 'Nothing new to add yet.' : `Adds ${add.length} ${add.length === 1 ? 'fact' : 'facts'}.`}
            {known > 0 && ` ${known} already in your background ${known === 1 ? 'is' : 'are'} left out.`}
            {over > 0 && ` That is ${over} characters over the ${maxLength.toLocaleString('en')} limit: shorten the text.`}
          </small>
          <div className="actions">
            <button
              type="button"
              className="primary"
              disabled={add.length === 0 || over > 0}
              onClick={() => {
                onChange(next);
                setText(null);
              }}
            >
              {add.length > 1 ? `Add ${add.length} facts` : 'Add'}
            </button>
            <button type="button" className="quiet" onClick={() => setText(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </>
  );
}
