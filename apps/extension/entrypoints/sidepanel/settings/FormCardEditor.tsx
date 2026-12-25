import { useEffect, useRef, useState } from 'react';
import { PencilIcon, TrashIcon } from '@/components/RowIcons';
import { type CardField, cardFieldsSchema, MAX_CARD_FIELDS } from '@sabiobra/contracts';
import { useAutosave } from '@/hooks/use-autosave';
import { httpsAddress } from '@/utils/card-value';
import { CardSuggest } from './CardSuggest';
import { SaveStatus } from './SaveStatus';
import type { SetupStep } from './setup-step';
import { useFormCard } from './use-form-card';

/**
 * Settings → Profile → Autofill data: fields with a name and a value that Autofill types into
 * application forms. "Suggest" proposes them from Background and the library; any can be renamed or
 * removed. Code reads what a field means from its name and value (`meaningOf`, ADR 0011).
 */
export function FormCardEditor(
  props: {
    /** Shown as a step of the setup wizard. */
    setup?: SetupStep;
  } = {},
) {
  const { setup } = props;
  const { state, save } = useFormCard();
  const saved = state.status === 'loaded' ? state.fields : [];
  const [draft, setDraft] = useState<CardField[]>(saved);
  /** The fields last sent to storage: reading them back must not overwrite what was typed since. */
  const sent = useRef<string | null>(null);
  // The field whose name is being typed, by its index.
  const [renaming, setRenaming] = useState<number | null>(null);
  const nameInput = useRef<HTMLInputElement>(null);

  // Show the stored values once they have loaded, or when another place changed them.
  useEffect(() => {
    if (state.status === 'loaded' && JSON.stringify(state.fields) !== sent.current) setDraft(state.fields);
  }, [state]);
  useEffect(() => {
    if (renaming !== null) nameInput.current?.focus();
  }, [renaming]);

  // A field still waiting for its name is not saved yet; one left without a name is removed.
  const named = draft.filter((field) => field.label.trim() !== '');
  const parsed = cardFieldsSchema.safeParse(named);
  // The first problem of each field, keyed by its path ("2.value"); "" for the list. Added fields
  // come last, so the paths of the named ones match the shown rows.
  const errors = new Map<string, string>();
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const path = issue.path.join('.');
      if (!errors.has(path)) errors.set(path, issue.message);
    }
  }
  // Saved as the user types (plan N3); unreadable stored data is replaced only by an edit.
  const autosave = useAutosave({
    value: named,
    ready: state.status !== 'loading',
    save: async (fields) => {
      const valid = cardFieldsSchema.parse(fields);
      sent.current = JSON.stringify(valid);
      await save(valid);
    },
    check: (fields) => (cardFieldsSchema.safeParse(fields).success ? null : 'Not saved: fix the marked fields.'),
  });

  if (state.status === 'loading') return <p role="status">Loading the autofill data…</p>;

  const set = (fields: CardField[]) => setDraft(fields);
  const change = (index: number, field: Partial<CardField>) =>
    set(draft.map((kept, i) => (i === index ? { ...kept, ...field } : kept)));
  const remove = (index: number) => {
    setRenaming(null);
    set(draft.filter((_, i) => i !== index));
  };
  // A field left without a name is not kept.
  const doneRenaming = (index: number) => {
    setRenaming(null);
    if (draft[index]?.label.trim() === '') remove(index);
  };

  const error = (path: string) =>
    errors.has(path) ? (
      <small role="alert" id={`card-error-${path}`}>
        {errors.get(path)}
      </small>
    ) : null;

  const control = (field: CardField, index: number) => {
    const invalid = errors.has(`${index}.value`);
    const common = {
      'aria-labelledby': renaming === index ? undefined : `card-field-${index}`,
      'aria-label': renaming === index ? 'Field value' : undefined,
      'aria-invalid': invalid,
      'aria-describedby': invalid ? `card-error-${index}.value` : undefined,
    };
    return (
      <input
        {...common}
        type="text"
        value={field.value}
        maxLength={500}
        onChange={(event) => change(index, { value: event.target.value })}
        onBlur={() => {
          const value = httpsAddress(field.value);
          if (value !== field.value) change(index, { value });
        }}
      />
    );
  };

  const body = (
    <>
      {state.status === 'unreadable' && (
        <p role="alert">Your saved autofill data could not be read and was left unchanged. Your first edit here replaces it.</p>
      )}
      <CardSuggest draft={draft} onAdd={set} />
      <div ref={autosave.area}>
        {draft.length === 0 ? (
          <p>
            <small>No fields yet: suggest them from your Background and documents, or add your own.</small>
          </p>
        ) : (
          <div className="field-grid card-fields">
            {draft.map((field, index) => (
              <div
                // biome-ignore lint/suspicious/noArrayIndexKey: fields have no identity; the index is the path of their errors.
                key={index}
                className="field card-field"
              >
                {renaming === index ? (
                  <input
                    ref={nameInput}
                    type="text"
                    className="card-field-name"
                    value={field.label}
                    maxLength={60}
                    placeholder="Field name, such as Pronouns or GitHub"
                    aria-label="Field name"
                    onChange={(event) => change(index, { label: event.target.value })}
                    onBlur={() => doneRenaming(index)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === 'Escape') {
                        event.preventDefault();
                        doneRenaming(index);
                      }
                    }}
                  />
                ) : (
                  <span className="card-field-head">
                    <span id={`card-field-${index}`}>{field.label}</span>
                    <button
                      type="button"
                      className="skill-edit"
                      aria-label={`Rename "${field.label}"`}
                      title="Rename"
                      onClick={() => setRenaming(index)}
                    >
                      <PencilIcon />
                    </button>
                    <button
                      type="button"
                      className="skill-edit skill-delete"
                      aria-label={`Remove "${field.label}"`}
                      title="Remove"
                      onClick={() => remove(index)}
                    >
                      <TrashIcon />
                    </button>
                  </span>
                )}
                {control(field, index)}
                {error(`${index}.label`)}
                {error(`${index}.value`)}
              </div>
            ))}
          </div>
        )}
        {error('')}
        <div className="actions">
          <button
            type="button"
            onClick={() => {
              set([...draft, { label: '', value: '' }]);
              setRenaming(draft.length);
            }}
            disabled={draft.length >= MAX_CARD_FIELDS || renaming !== null}
          >
            + Add field
          </button>
        </div>

        <SaveStatus state={autosave.state} onUndo={() => void autosave.undo().then(setDraft)} />
        {setup && (
          <p>
            <button type="button" className="primary" onClick={() => void autosave.flush().then(setup.onContinue)}>
              {setup.continueLabel}
            </button>{' '}
            {setup.actions}
          </p>
        )}
      </div>
    </>
  );
  // In the wizard, the step gives the heading and why.
  if (setup) return <div>{body}</div>;
  return (
    <section aria-labelledby="form-card-heading">
      <h2 id="form-card-heading">Autofill data</h2>
      <p className="lead">
        Fields the app types into application forms itself: a form field with the same name, or asking the same, gets the value.
        Their values are never sent to the model; their names help it match the form's questions.
      </p>
      {body}
    </section>
  );
}
