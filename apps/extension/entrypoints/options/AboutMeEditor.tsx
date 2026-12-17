import { useEffect, useState } from 'react';
import {
  EMPTY_USER_CONTEXT,
  userContextSchema,
  type CriterionImportance,
  type CriterionRule,
  type UserContext,
} from '@sabiobra/contracts';
import { CRITERION_TEMPLATES } from '@/utils/criterion-templates';
import type { UserContextState } from '@/hooks/use-user-context';

const MAX_ABOUT_ME = 4_000;
const MAX_CRITERIA = 20;
const MAX_CRITERION = 300;

const IMPORTANCE_TEXT: Record<CriterionImportance, string> = {
  dealbreaker: 'Dealbreaker',
  important: 'Important',
  nice_to_have: 'Nice to have',
};

interface CriterionRow {
  key: number;
  text: string;
  importance: CriterionImportance;
  /** Set by a template; its text is fixed so that it keeps saying what the rule checks. */
  rule?: CriterionRule;
}

let nextKey = 0;
const toRows = (context: UserContext): CriterionRow[] => context.criteria.map((criterion) => ({ key: nextKey++, ...criterion }));

/** Options → Profile → About me and criteria: what analysis sends to the model with the job. */
export function AboutMeEditor(props: { state: UserContextState; onSave: (context: UserContext) => Promise<void> }) {
  const { state, onSave } = props;
  const saved = state.status === 'loaded' ? state.context : EMPTY_USER_CONTEXT;

  const [aboutMe, setAboutMe] = useState(saved.aboutMe);
  const [rows, setRows] = useState<CriterionRow[]>(() => toRows(saved));
  const [message, setMessage] = useState<string | null>(null);

  // Show the stored values once they have loaded.
  useEffect(() => {
    if (state.status !== 'loaded') return;
    setAboutMe(state.context.aboutMe);
    setRows(toRows(state.context));
  }, [state]);

  if (state.status === 'loading') return <p role="status">Loading About me…</p>;

  const draft: UserContext = {
    version: 2,
    aboutMe,
    criteria: rows
      .filter((row) => row.text.trim() !== '')
      .map((row) => ({ text: row.text.trim(), importance: row.importance, ...(row.rule && { rule: row.rule }) })),
  };
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved) || state.status === 'unreadable';

  const updateRow = (key: number, change: Partial<CriterionRow>) =>
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...change } : row)));

  const save = async () => {
    const parsed = userContextSchema.safeParse(draft);
    if (!parsed.success) {
      setMessage('Some fields are too long. Shorten them, then save again.');
      return;
    }
    await onSave(parsed.data);
    setMessage('Saved on this computer.');
  };

  return (
    <section aria-labelledby="about-me-heading">
      <h3 id="about-me-heading">About me &amp; criteria</h3>

      {state.status === 'unreadable' && (
        <p role="alert">
          Your saved details could not be read and were left unchanged. Saving replaces them with what you enter here.
        </p>
      )}

      <label className="field">
        <span>About me</span>
        <small>One fact per line: skills, experience, where you live and can work, citizenship.</small>
        <textarea
          value={aboutMe}
          onChange={(event) => setAboutMe(event.target.value)}
          maxLength={MAX_ABOUT_ME}
          rows={8}
          placeholder={'5 years of TypeScript and Node.js\nLive in Uruguay, Uruguayan citizen\nNo security clearance'}
        />
        <small className="counter">
          {aboutMe.length}/{MAX_ABOUT_ME}
        </small>
      </label>

      <fieldset>
        <legend>My criteria for a suitable job</legend>
        {rows.length === 0 && <p>No criteria yet. Add your own, or one of the ready rules below.</p>}
        {rows.map((row) => (
          <div key={row.key} className="row">
            <input
              type="text"
              value={row.text}
              onChange={(event) => updateRow(row.key, { text: event.target.value })}
              maxLength={MAX_CRITERION}
              placeholder="Remote work from Uruguay is allowed"
              aria-label="Criterion"
              readOnly={row.rule !== undefined}
              title={row.rule ? 'Checked by a rule, without a model; its text cannot be changed.' : row.text}
            />
            {row.rule && <small className="badge">checked by rule</small>}
            <select
              value={row.importance}
              onChange={(event) => updateRow(row.key, { importance: event.target.value as CriterionImportance })}
              aria-label="Importance"
            >
              {Object.entries(IMPORTANCE_TEXT).map(([value, text]) => (
                <option key={value} value={value}>
                  {text}
                </option>
              ))}
            </select>
            <button type="button" onClick={() => setRows((current) => current.filter((r) => r.key !== row.key))}>
              Remove
            </button>
          </div>
        ))}
        <div className="actions">
          <button
            type="button"
            onClick={() => setRows((current) => [...current, { key: nextKey++, text: '', importance: 'important' }])}
            disabled={rows.length >= MAX_CRITERIA}
          >
            Add criterion
          </button>
          {CRITERION_TEMPLATES.filter(({ criterion }) => !rows.some((row) => row.text.trim() === criterion.text)).map(
            ({ button, criterion }) => (
              <button
                key={button}
                type="button"
                onClick={() => setRows((current) => [...current, { key: nextKey++, ...criterion }])}
                disabled={rows.length >= MAX_CRITERIA}
                title={`Adds "${criterion.text}" as a dealbreaker checked without a model`}
              >
                + {button}
              </button>
            ),
          )}
        </div>
      </fieldset>

      <p>
        <button type="button" onClick={() => void save()} disabled={!dirty}>
          Save
        </button>{' '}
        {message && <span role="status">{message}</span>}
      </p>
      <p>
        <small>Stored only in this browser. Sent to the model with the job when a skill checks fit.</small>
      </p>
    </section>
  );
}
