import { type ReactNode, useEffect, useRef, useState } from 'react';
import { PencilIcon, TrashIcon } from '@/components/RowIcons';
import { EMPTY_FORM_CARD, formCardSchema, type FormCard } from '@sabiobra/contracts';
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

const YES_NO: { key: 'needsSponsorship' | 'willingToRelocate'; label: string }[] = [
  { key: 'needsSponsorship', label: 'Needs visa sponsorship' },
  { key: 'willingToRelocate', label: 'Willing to relocate' },
];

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

  const textField = (key: TextKey, wide = false) => {
    const { label, max, type, autoComplete, placeholder } = TEXT_FIELDS[key];
    return (
      <div className={wide ? 'wide' : undefined}>
        <label className="field">
          <span>{label}</span>
          <input
            type={type ?? 'text'}
            value={draft[key]}
            onChange={(event) => set({ [key]: event.target.value })}
            maxLength={max}
            autoComplete={autoComplete}
            placeholder={placeholder}
            aria-invalid={errors.has(key)}
            aria-describedby={errors.has(key) ? `card-error-${key}` : undefined}
          />
        </label>
        {error(key)}
      </div>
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
            <h3 className="group-title">Contact</h3>
            <div className="field-grid">
              {textField('fullName')}
              {textField('email')}
              {textField('phone')}
              {textField('city')}
              {textField('country')}
            </div>

            <h3 className="group-title">Work</h3>
            <div className="field-grid">
              {/* A sentence, so it takes a whole row; the fields after it come in pairs. */}
              {textField('workAuthorization', true)}
              {YES_NO.map(({ key, label }) => (
                <div key={key}>
                  <label className="field">
                    <span>{label}</span>
                    <select
                      value={draft[key] ?? ''}
                      onChange={(event) =>
                        set({ [key]: event.target.value === '' ? null : (event.target.value as 'yes' | 'no') })
                      }
                    >
                      <option value="">Not given</option>
                      <option value="yes">Yes</option>
                      <option value="no">No</option>
                    </select>
                  </label>
                </div>
              ))}
              <div>
                <label className="field">
                  <span>Available from</span>
                  <input
                    type="date"
                    value={draft.availableFrom ?? ''}
                    onChange={(event) => set({ availableFrom: event.target.value === '' ? null : event.target.value })}
                  />
                </label>
                {error('availableFrom')}
              </div>
              {textField('noticePeriod')}
              {textField('salaryExpectation', true)}
            </div>

            <h3 className="group-title">Your own fields</h3>
            <p>
              <small>
                Anything else forms ask you, such as "Pronouns" or "Instagram handle": a form field with this name gets the value.
                Typed in by the app, never sent to the model.
              </small>
            </p>
            <OwnFields
              fields={draft.custom}
              onChange={(custom) => set({ custom })}
              error={(index, part) => error(`custom.${index}.${part}`)}
            />
            {error('custom')}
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

type OwnField = FormCard['custom'][number];

/**
 * The own fields laid out as the card's fields: the name above the value. Rename and remove show on
 * hover or keyboard focus of the name; a new field starts with its name to type.
 */
function OwnFields(props: {
  fields: OwnField[];
  onChange: (fields: OwnField[]) => void;
  error: (index: number, part: 'label' | 'value') => ReactNode;
}) {
  const { fields, onChange, error } = props;
  const [renaming, setRenaming] = useState<number | null>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (renaming !== null) nameInput.current?.focus();
  }, [renaming]);

  const change = (index: number, field: Partial<OwnField>) =>
    onChange(fields.map((own, i) => (i === index ? { ...own, ...field } : own)));
  const remove = (index: number) => {
    setRenaming(null);
    onChange(fields.filter((_, i) => i !== index));
  };
  // A field left without a name is not kept.
  const doneRenaming = (index: number) => {
    setRenaming(null);
    if (fields[index]?.label.trim() === '') remove(index);
  };

  return (
    <>
      {fields.length > 0 && (
        <div className="field-grid">
          {fields.map((own, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: rows have no identity; the index is the path of their errors.
            <div key={index} className="field own-field">
              {renaming === index ? (
                <input
                  ref={nameInput}
                  type="text"
                  className="own-field-name"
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
              ) : (
                <span className="own-field-head">
                  <span id={`own-field-${index}`}>{own.label}</span>
                  <button
                    type="button"
                    className="own-field-action"
                    aria-label={`Rename "${own.label}"`}
                    title="Rename"
                    onClick={() => setRenaming(index)}
                  >
                    <PencilIcon />
                  </button>
                  <button
                    type="button"
                    className="own-field-action own-field-delete"
                    aria-label={`Remove "${own.label}"`}
                    title="Remove"
                    onClick={() => remove(index)}
                  >
                    <TrashIcon />
                  </button>
                </span>
              )}
              <input
                type="text"
                value={own.value}
                maxLength={500}
                aria-labelledby={renaming === index ? undefined : `own-field-${index}`}
                aria-label={renaming === index ? 'Field value' : undefined}
                onChange={(event) => change(index, { value: event.target.value })}
              />
              {error(index, 'label')}
              {error(index, 'value')}
            </div>
          ))}
        </div>
      )}
      <div className="actions">
        <button
          type="button"
          onClick={() => {
            onChange([...fields, { label: '', value: '' }]);
            setRenaming(fields.length);
          }}
          disabled={fields.length >= MAX_OWN_FIELDS || renaming !== null}
        >
          + Add field
        </button>
      </div>
    </>
  );
}
