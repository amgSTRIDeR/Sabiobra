import { type ReactNode, useEffect, useRef, useState } from 'react';
import { PencilIcon, TrashIcon } from '@/components/RowIcons';
import { EMPTY_FORM_CARD, type FormCard, formCardSchema, USUAL_FORM_FIELDS, type UsualFormField } from '@sabiobra/contracts';
import { CardSuggest } from './CardSuggest';
import type { SetupStep } from './setup-step';
import { useFormCard } from './use-form-card';

type TextKey = 'fullName' | 'email' | 'phone' | 'city' | 'country' | 'workAuthorization' | 'noticePeriod' | 'salaryExpectation';

const TEXT_FIELDS: Record<TextKey, { label: string; max: number; type?: string; autoComplete?: string; placeholder?: string }> = {
  fullName: { label: 'Full name', max: 100, autoComplete: 'name' },
  email: { label: 'Email', max: 254, type: 'email', autoComplete: 'email' },
  phone: { label: 'Phone', max: 40, type: 'tel', autoComplete: 'tel', placeholder: '+598 99 123 456' },
  city: { label: 'City', max: 100, autoComplete: 'address-level2' },
  country: { label: 'Country', max: 100, autoComplete: 'country-name' },
  workAuthorization: { label: 'Work authorization', max: 300, placeholder: 'Uruguayan citizen; may work in Uruguay' },
  noticePeriod: { label: 'Notice period', max: 100, placeholder: '1 month' },
  salaryExpectation: { label: 'Salary expectation', max: 100, placeholder: 'USD 5,000 per month' },
};

const YES_NO_LABEL = { needsSponsorship: 'Needs visa sponsorship', willingToRelocate: 'Willing to relocate' } as const;

const usualLabel = (key: UsualFormField): string =>
  key === 'needsSponsorship' || key === 'willingToRelocate'
    ? YES_NO_LABEL[key]
    : key === 'availableFrom'
      ? 'Available from'
      : TEXT_FIELDS[key].label;

// A sentence takes a whole row once the panel is wide.
const WIDE = new Set<UsualFormField>(['workAuthorization', 'salaryExpectation']);

const MAX_LINKS = 10;
const MAX_OWN_FIELDS = 30;

/**
 * Settings → Profile → Form card: the values Autofill inserts into application forms. Code inserts
 * them; they are never sent to the model (PROJECT.md §9.1).
 */
export function FormCardEditor(
  props: {
    /** Shown as a step of the setup wizard. */
    setup?: SetupStep;
    /** In the wizard, the links and the other fields are steps of their own. */
    part?: 'links' | 'fields';
  } = {},
) {
  const { setup, part } = props;
  const { state, save } = useFormCard();
  const saved = state.status === 'loaded' ? state.card : EMPTY_FORM_CARD;
  const [draft, setDraft] = useState<FormCard>(saved);
  const [errors, setErrors] = useState<Map<string, string>>(new Map());
  const [message, setMessage] = useState<string | null>(null);
  // The own field whose name is being typed, by its index.
  const [renaming, setRenaming] = useState<number | null>(null);

  // Show the stored values once they have loaded.
  useEffect(() => {
    if (state.status === 'loaded') setDraft(state.card);
  }, [state]);

  if (state.status === 'loading') return <p role="status">Loading the form card…</p>;

  const dirty = JSON.stringify(draft) !== JSON.stringify(saved) || state.status === 'unreadable';
  const set = (change: Partial<FormCard>) => {
    setDraft((current) => ({ ...current, ...change }));
    setMessage(null);
  };

  const submit = async () => {
    if (setup && !dirty) {
      setup.onSaved();
      return;
    }
    const parsed = formCardSchema.safeParse(draft);
    if (!parsed.success) {
      // The first problem of each field, keyed by its path ("email", "links.0.url").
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
        {' '}
        {errors.get(path)}
      </small>
    ) : null;

  const invalid = (key: string) => ({
    'aria-invalid': errors.has(key),
    'aria-describedby': errors.has(key) ? `card-error-${key}` : undefined,
  });

  const usualControl = (key: UsualFormField) => {
    if (key === 'needsSponsorship' || key === 'willingToRelocate') {
      return (
        <select
          aria-labelledby={`card-field-${key}`}
          value={draft[key] ?? ''}
          onChange={(event) => set({ [key]: event.target.value === '' ? null : (event.target.value as 'yes' | 'no') })}
        >
          <option value="">Not given</option>
          <option value="yes">Yes</option>
          <option value="no">No</option>
        </select>
      );
    }
    if (key === 'availableFrom') {
      return (
        <input
          type="date"
          aria-labelledby={`card-field-${key}`}
          value={draft.availableFrom ?? ''}
          onChange={(event) => set({ availableFrom: event.target.value === '' ? null : event.target.value })}
          {...invalid(key)}
        />
      );
    }
    const { max, type, autoComplete, placeholder } = TEXT_FIELDS[key];
    return (
      <input
        type={type ?? 'text'}
        aria-labelledby={`card-field-${key}`}
        value={draft[key]}
        onChange={(event) => set({ [key]: event.target.value })}
        maxLength={max}
        autoComplete={autoComplete}
        placeholder={placeholder}
        {...invalid(key)}
      />
    );
  };

  const body = (
    <>
      {state.status === 'unreadable' && (
        <p role="alert">
          Your saved form card could not be read and was left unchanged. Saving replaces it with what you enter here.
        </p>
      )}
      <CardSuggest draft={draft} part={part} onAdd={(next) => set(next)} />
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        {part !== 'links' && (
          <>
            <p>
              <small>
                A form field with the same name gets the value. Remove the fields you never give; add your own, such as "Pronouns"
                or "Instagram handle".
              </small>
            </p>
            <div className="field-grid card-fields">
              {USUAL_FORM_FIELDS.filter((key) => !draft.hidden.includes(key)).map((key) => (
                <CardField
                  key={key}
                  id={key}
                  label={usualLabel(key)}
                  wide={WIDE.has(key)}
                  onRemove={() =>
                    set({ [key]: key === 'availableFrom' || key in YES_NO_LABEL ? null : '', hidden: [...draft.hidden, key] })
                  }
                  error={error(key)}
                >
                  {usualControl(key)}
                </CardField>
              ))}
              <OwnFields
                fields={draft.custom}
                onChange={(custom) => set({ custom })}
                error={(index, part) => error(`custom.${index}.${part}`)}
                renaming={renaming}
                onRenaming={setRenaming}
              />
            </div>
            {error('custom')}
            <div className="actions">
              <button
                type="button"
                onClick={() => {
                  set({ custom: [...draft.custom, { label: '', value: '' }] });
                  setRenaming(draft.custom.length);
                }}
                disabled={draft.custom.length >= MAX_OWN_FIELDS || renaming !== null}
              >
                + Add field
              </button>
              {draft.hidden.map((key) => (
                <button
                  key={key}
                  type="button"
                  className="quiet"
                  aria-label={`Bring back "${usualLabel(key)}"`}
                  onClick={() => set({ hidden: draft.hidden.filter((removed) => removed !== key) })}
                >
                  + {usualLabel(key)}
                </button>
              ))}
            </div>
          </>
        )}

        {part !== 'fields' && (
          <fieldset>
            <legend>Profile links</legend>
            <p>
              <small>
                For forms that ask for a portfolio, GitHub or LinkedIn: a name the form may use and the page address, starting
                with https://.
              </small>
            </p>
            {draft.links.map((link, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: rows have no identity; the index is the path of their errors.
              <div key={index} className="row link-row">
                <input
                  type="text"
                  value={link.label}
                  onChange={(event) =>
                    set({ links: draft.links.map((l, i) => (i === index ? { ...l, label: event.target.value } : l)) })
                  }
                  maxLength={50}
                  placeholder="GitHub"
                  aria-label="Link name"
                />
                <input
                  type="url"
                  className="link-address"
                  value={link.url}
                  onChange={(event) =>
                    set({ links: draft.links.map((l, i) => (i === index ? { ...l, url: event.target.value } : l)) })
                  }
                  placeholder="https://github.com/you"
                  aria-label="Link address"
                />
                <button
                  type="button"
                  className="quiet icon"
                  aria-label="Remove link"
                  title="Remove"
                  onClick={() => set({ links: draft.links.filter((_, i) => i !== index) })}
                >
                  ×
                </button>
                {error(`links.${index}.label`)}
                {error(`links.${index}.url`)}
              </div>
            ))}
            <div className="actions">
              <button
                type="button"
                onClick={() => set({ links: [...draft.links, { label: '', url: '' }] })}
                disabled={draft.links.length >= MAX_LINKS}
              >
                + Add link
              </button>
            </div>
          </fieldset>
        )}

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
        The app types these into application forms itself; they are never sent to the model. Leave empty what you prefer to type
        on each site.
      </p>
      {body}
    </section>
  );
}

/**
 * A field of the card, usual or own: its name above its value, as one record that a faint tint marks
 * on hover. Rename (own fields only) and remove show beside the name on hover or keyboard focus.
 */
function CardField(props: {
  id: string;
  label: string;
  wide?: boolean;
  onRename?: () => void;
  onRemove: () => void;
  error: ReactNode;
  children: ReactNode;
}) {
  const { id, label, wide, onRename, onRemove, error, children } = props;
  return (
    <div className={wide ? 'field card-field wide' : 'field card-field'}>
      <span className="card-field-head">
        <span id={`card-field-${id}`}>{label}</span>
        {onRename && (
          <button type="button" className="skill-edit" aria-label={`Rename "${label}"`} title="Rename" onClick={onRename}>
            <PencilIcon />
          </button>
        )}
        <button
          type="button"
          className="skill-edit skill-delete"
          aria-label={`Remove "${label}"`}
          title="Remove"
          onClick={onRemove}
        >
          <TrashIcon />
        </button>
      </span>
      {children}
      {error}
    </div>
  );
}

type OwnField = FormCard['custom'][number];

/** The own fields, after the usual ones in the same grid; a new one starts with its name to type. */
function OwnFields(props: {
  fields: OwnField[];
  onChange: (fields: OwnField[]) => void;
  error: (index: number, part: 'label' | 'value') => ReactNode;
  renaming: number | null;
  onRenaming: (index: number | null) => void;
}) {
  const { fields, onChange, error, renaming, onRenaming } = props;
  const nameInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (renaming !== null) nameInput.current?.focus();
  }, [renaming]);

  const change = (index: number, field: Partial<OwnField>) =>
    onChange(fields.map((own, i) => (i === index ? { ...own, ...field } : own)));
  const remove = (index: number) => {
    onRenaming(null);
    onChange(fields.filter((_, i) => i !== index));
  };
  // A field left without a name is not kept.
  const doneRenaming = (index: number) => {
    onRenaming(null);
    if (fields[index]?.label.trim() === '') remove(index);
  };

  return fields.map((own, index) => {
    const value = (
      <input
        type="text"
        value={own.value}
        maxLength={500}
        aria-labelledby={renaming === index ? undefined : `card-field-own-${index}`}
        aria-label={renaming === index ? 'Field value' : undefined}
        onChange={(event) => change(index, { value: event.target.value })}
      />
    );
    const errors = (
      <>
        {error(index, 'label')}
        {error(index, 'value')}
      </>
    );
    if (renaming === index) {
      return (
        // biome-ignore lint/suspicious/noArrayIndexKey: rows have no identity; the index is the path of their errors.
        <div key={index} className="field card-field">
          <input
            ref={nameInput}
            type="text"
            className="card-field-name"
            value={own.label}
            maxLength={60}
            placeholder="Field name, such as Pronouns"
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
          {value}
          {errors}
        </div>
      );
    }
    return (
      <CardField
        // biome-ignore lint/suspicious/noArrayIndexKey: rows have no identity; the index is the path of their errors.
        key={index}
        id={`own-${index}`}
        label={own.label}
        onRename={() => onRenaming(index)}
        onRemove={() => remove(index)}
        error={errors}
      >
        {value}
      </CardField>
    );
  });
}
