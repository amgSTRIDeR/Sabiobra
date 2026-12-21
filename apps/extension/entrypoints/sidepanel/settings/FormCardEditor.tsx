import { useEffect, useRef, useState } from 'react';
import { PencilIcon, TrashIcon } from '@/components/RowIcons';
import { type CardField, cardFieldsSchema, MAX_CARD_FIELDS } from '@sabiobra/contracts';
import { httpsAddress } from '@/utils/card-value';
import { CardSuggest } from './CardSuggest';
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
  const [errors, setErrors] = useState<Map<string, string>>(new Map());
  const [message, setMessage] = useState<string | null>(null);
  // The field whose name is being typed, by its index.
  const [renaming, setRenaming] = useState<number | null>(null);
  const nameInput = useRef<HTMLInputElement>(null);

  // Show the stored values once they have loaded.
  useEffect(() => {
    if (state.status === 'loaded') setDraft(state.fields);
  }, [state]);
  useEffect(() => {
    if (renaming !== null) nameInput.current?.focus();
  }, [renaming]);

  if (state.status === 'loading') return <p role="status">Loading the autofill data…</p>;

  const dirty = JSON.stringify(draft) !== JSON.stringify(saved) || state.status === 'unreadable';
  const set = (fields: CardField[]) => {
    setDraft(fields);
    setErrors(new Map());
    setMessage(null);
  };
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

  const submit = async () => {
    if (setup && !dirty) {
      setup.onSaved();
      return;
    }
    const parsed = cardFieldsSchema.safeParse(draft);
    if (!parsed.success) {
      // The first problem of each field, keyed by its path ("2.value"); "" for the list.
      const found = new Map<string, string>();
      for (const issue of parsed.error.issues) {
        const path = issue.path.join('.');
        if (!found.has(path)) found.set(path, issue.message);
      }
      setErrors(found);
      setMessage('Fix the marked fields, then save again.');
      return;
    }
    setErrors(new Map());
    await save(parsed.data);
    setDraft(parsed.data);
    setMessage('Saved on this computer.');
    setup?.onSaved();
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
        <p role="alert">
          Your saved autofill data could not be read and was left unchanged. Saving replaces it with what you enter here.
        </p>
      )}
      <CardSuggest draft={draft} onAdd={set} />
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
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

        <p>
          <button type="submit" className="primary" disabled={!dirty && !setup}>
            {setup?.saveLabel ?? 'Save'}
          </button>{' '}
          {setup?.actions}
          {message && <span role="status">{message}</span>}
        </p>
      </form>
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
