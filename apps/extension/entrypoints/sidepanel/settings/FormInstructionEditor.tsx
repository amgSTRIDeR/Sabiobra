import { useEffect, useState } from 'react';
import { MAX_SKILL_INSTRUCTION_LENGTH } from '@sabiobra/contracts';
import { DEFAULT_FORM_INSTRUCTION } from '@sabiobra/text-writer';
import { useAutosave } from '@/hooks/use-autosave';
import { loadFormInstruction, saveFormInstruction } from '@/utils/form-instruction';
import { SaveStatus } from './SaveStatus';

/**
 * Settings → Profile → Instruction for forms (PROJECT.md §9.1, ADR 0010): how the model answers the
 * questions of an application form, such as "Why us?", gender or military status. Starts with the default.
 */
export function FormInstructionEditor() {
  const [saved, setSaved] = useState<string | null>(null);
  const [draft, setDraft] = useState('');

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

  // Saved as the user types (plan N3).
  const autosave = useAutosave({
    value: draft,
    ready: saved !== null,
    save: (value) => saveFormInstruction(browser.storage.local, value),
  });

  if (saved === null) return <p role="status">Loading the instruction for forms…</p>;

  return (
    <section aria-labelledby="form-instruction-heading">
      <h2 id="form-instruction-heading">Instruction for forms</h2>
      <p className="lead">
        How the model answers the questions of an application form, from your background. Say here how to answer questions such as
        gender or military status; without that, it declines to answer them.
      </p>
      <div ref={autosave.area}>
        <textarea
          className="auto-grow"
          value={draft}
          maxLength={MAX_SKILL_INSTRUCTION_LENGTH}
          aria-label="Instruction for forms"
          onChange={(event) => setDraft(event.target.value)}
        />
        <p>
          <button type="button" disabled={draft === DEFAULT_FORM_INSTRUCTION} onClick={() => setDraft(DEFAULT_FORM_INSTRUCTION)}>
            Use the default
          </button>
        </p>
        <SaveStatus state={autosave.state} onUndo={() => void autosave.undo().then(setDraft)} />
      </div>
    </section>
  );
}
