import { useEffect, useRef, useState } from 'react';
import { PencilIcon, TrashIcon } from '@/components/RowIcons';
import { type CardField, CARD_FIELD_TYPES, type CardFieldType, cardFieldsSchema } from '@sabiobra/contracts';
import { autoType } from '@/utils/card-type';
import { CardSuggest } from './CardSuggest';
import type { SetupStep } from './setup-step';
import { useFormCard } from './use-form-card';

const MAX_LINKS = 10;
const MAX_OWN_FIELDS = 30;

/** The control a typed value takes; a field without a type is plain text. */
const CONTROL: Partial<Record<CardFieldType, { type: string; max: number; autoComplete?: string; placeholder?: string }>> = {
  fullName: { type: 'text', max: 100, autoComplete: 'name' },
  email: { type: 'email', max: 254, autoComplete: 'email' },
  phone: { type: 'tel', max: 40, autoComplete: 'tel' },
  city: { type: 'text', max: 100, autoComplete: 'address-level2' },
  country: { type: 'text', max: 100, autoComplete: 'country-name' },
  workAuthorization: { type: 'text', max: 300 },
  noticePeriod: { type: 'text', max: 100 },
  salaryExpectation: { type: 'text', max: 100 },
  availableFrom: { type: 'date', max: 10 },
  link: { type: 'url', max: 2_000, placeholder: 'https://' },
};

/** The type as its tag shows it; "Text" is no type. */
const TYPE_NAME: Record<CardFieldType, string> = {
  fullName: 'Name',
  email: 'Email',
  phone: 'Phone',
  city: 'City',
  country: 'Country',
  workAuthorization: 'Work permit',
  needsSponsorship: 'Visa: yes/no',
  willingToRelocate: 'Relocate: yes/no',
  noticePeriod: 'Notice',
  availableFrom: 'Date',
  salaryExpectation: 'Salary',
  link: 'Link',
};
const YES_NO = new Set<CardFieldType | undefined>(['needsSponsorship', 'willingToRelocate']);

// A sentence takes a whole row once the panel is wide.
const WIDE = new Set<CardFieldType | undefined>(['workAuthorization']);

/**
 * Settings → Profile → Autofill data: fields with a name and a value that Autofill types into
 * application forms. "Suggest" proposes them from Background and the library; any can be renamed or
 * removed. A field's hidden type tells Autofill and the letter header what it holds (ADR 0011).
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
  // Fields whose type the user set or took away by hand: code no longer guesses theirs.
  const [manual, setManual] = useState<ReadonlySet<number>>(new Set());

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
    setManual(new Set([...manual].filter((i) => i !== index).map((i) => (i > index ? i - 1 : i))));
    set(draft.filter((_, i) => i !== index));
  };
  // Once a name or a value is typed, a field without a type gets the one it most likely has.
  const guess = (index: number) => {
    const field = draft[index];
    if (field === undefined || manual.has(index)) return;
    const typed = autoType(field, draft);
    if (typed !== field) change(index, typed);
  };
  const setType = (index: number, type: CardFieldType | undefined) => {
    setManual(new Set([...manual, index]));
    const field = draft[index]!;
    // A yes/no field holds only yes or no: another value is chosen again.
    const value = YES_NO.has(type) && field.value !== 'yes' && field.value !== 'no' ? '' : field.value;
    set(draft.map((kept, i) => (i === index ? { label: kept.label, value, ...(type ? { type } : {}) } : kept)));
  };
  // A field left without a name is not kept.
  const doneRenaming = (index: number) => {
    setRenaming(null);
    if (draft[index]?.label.trim() === '') remove(index);
    else guess(index);
  };
  const untyped = draft.filter((field) => field.type === undefined).length;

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
    if (field.type === 'needsSponsorship' || field.type === 'willingToRelocate') {
      return (
        <select {...common} value={field.value} onChange={(event) => change(index, { value: event.target.value })}>
          {field.value !== 'yes' && field.value !== 'no' && (
            <option value="" disabled>
              Choose
            </option>
          )}
          <option value="yes">Yes</option>
          <option value="no">No</option>
        </select>
      );
    }
    const { type, max, autoComplete, placeholder } = (field.type && CONTROL[field.type]) || { type: 'text', max: 500 };
    return (
      <input
        {...common}
        type={type}
        value={field.value}
        maxLength={max}
        autoComplete={autoComplete}
        placeholder={placeholder}
        onChange={(event) => change(index, { value: event.target.value })}
        onBlur={() => guess(index)}
      />
    );
  };

  // The type as a quiet tag beside the name: code sets it, the user can change it or take it away.
  const typeTag = (field: CardField, index: number) => {
    const taken = new Set(draft.flatMap((other, i) => (i === index || other.type === undefined ? [] : [other.type])));
    return (
      <select
        className="card-field-type"
        aria-label={`Type of "${field.label}"`}
        title="What it holds: Autofill finds the form fields that ask for it, and checks the value"
        value={field.type ?? ''}
        onChange={(event) => setType(index, event.target.value === '' ? undefined : (event.target.value as CardFieldType))}
      >
        <option value="">Text</option>
        {CARD_FIELD_TYPES.map((type) => (
          <option key={type} value={type} disabled={type !== 'link' && taken.has(type)}>
            {TYPE_NAME[type]}
          </option>
        ))}
      </select>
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
                className={WIDE.has(field.type) ? 'field card-field wide' : 'field card-field'}
              >
                {renaming === index ? (
                  <input
                    ref={nameInput}
                    type="text"
                    className="card-field-name"
                    value={field.label}
                    maxLength={field.type === 'link' ? 50 : 60}
                    placeholder={field.type === 'link' ? 'Link name, such as GitHub' : 'Field name, such as Pronouns'}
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
                    {typeTag(field, index)}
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
                {error(`${index}.type`)}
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
            disabled={untyped >= MAX_OWN_FIELDS || renaming !== null}
          >
            + Add field
          </button>
          <button
            type="button"
            className="quiet"
            onClick={() => {
              set([...draft, { label: '', value: '', type: 'link' }]);
              setRenaming(draft.length);
            }}
            disabled={draft.filter((field) => field.type === 'link').length >= MAX_LINKS || renaming !== null}
          >
            + Add link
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
        They are never sent to the model.
      </p>
      {body}
    </section>
  );
}
