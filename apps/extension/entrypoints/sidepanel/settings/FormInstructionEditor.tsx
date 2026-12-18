import { useEffect, useState } from 'react';
import { MAX_SKILL_INSTRUCTION_LENGTH } from '@sabiobra/contracts';
import { DEFAULT_FORM_INSTRUCTION } from '@sabiobra/text-writer';
import { loadFormInstruction, saveFormInstruction } from '@/utils/form-instruction';

/**
 * Settings → Profile → Instruction for forms (PROJECT.md §9.1, ADR 0010): how the model answers the
 * questions of an application form, such as "Why us?", gender or military status. Starts with the default.
 */
export function FormInstructionEditor() {
  const [saved, setSaved] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let disposed = false;
    void loadFormInstruction(browser.storage.local).then((text) => {
      if (disposed) return;
      setSaved(text);
      setDraft(text);
    });
    return () => {
      disposed = true;
    };
  }, []);

  if (saved === null) return <p role="status">Loading the instruction for forms…</p>;

  const save = async () => {
    await saveFormInstruction(browser.storage.local, draft);
    const stored = await loadFormInstruction(browser.storage.local);
    setSaved(stored);
    setDraft(stored);
    setMessage('Saved on this computer.');
  };

  return (
    <section aria-labelledby="form-instruction-heading">
      <h2 id="form-instruction-heading">Instruction for forms</h2>
      <p className="lead">
        How the model answers the questions of an application form, from your background. Say here how to answer questions such as
        gender or military status; without that, it declines to answer them.
      </p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <textarea
          className="auto-grow"
          value={draft}
          maxLength={MAX_SKILL_INSTRUCTION_LENGTH}
          aria-label="Instruction for forms"
          onChange={(event) => {
            setDraft(event.target.value);
            setMessage(null);
          }}
        />
        <p>
          <button type="submit" className="primary" disabled={draft === saved}>
            Save
          </button>{' '}
          <button
            type="button"
            disabled={draft === DEFAULT_FORM_INSTRUCTION}
            onClick={() => {
              setDraft(DEFAULT_FORM_INSTRUCTION);
              setMessage(null);
            }}
          >
            Use the default
          </button>{' '}
          {message && <span role="status">{message}</span>}
        </p>
      </form>
    </section>
  );
}
