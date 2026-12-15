import { useEffect, useState } from 'react';
import {
  EMPTY_USER_CONTEXT,
  MAX_RUN_INSTRUCTION_LENGTH,
  userContextSchema,
  type CriterionImportance,
  type CriterionRule,
  type UserContext,
} from '@sabiobra/contracts';
import { CRITERION_TEMPLATES } from '@/utils/criterion-templates';
import type { UserContextState } from './use-user-context';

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
const toRows = (context: UserContext): CriterionRow[] =>
  context.criteria.map((criterion) => ({ key: nextKey++, ...criterion }));

/** Collapsible editor for what the user tells the app about themselves; saved in this browser only. */
export function UserContextPanel(props: { state: UserContextState; onSave: (context: UserContext) => Promise<void> }) {
  const { state, onSave } = props;
  const saved = state.status === 'loaded' ? state.context : EMPTY_USER_CONTEXT;

  const [aboutMe, setAboutMe] = useState(saved.aboutMe);
  const [rows, setRows] = useState<CriterionRow[]>(() => toRows(saved));
  const [instruction, setInstruction] = useState(saved.defaultRunInstruction);
  const [message, setMessage] = useState<string | null>(null);

  // Show the stored values once they have loaded.
  useEffect(() => {
    if (state.status !== 'loaded') return;
    setAboutMe(state.context.aboutMe);
    setRows(toRows(state.context));
    setInstruction(state.context.defaultRunInstruction);
  }, [state]);

  if (state.status === 'loading') return null;

  const draft: UserContext = {
    version: 1,
    aboutMe,
    criteria: rows
      .filter((row) => row.text.trim() !== '')
      .map((row) => ({ text: row.text.trim(), importance: row.importance, ...(row.rule && { rule: row.rule }) })),
    defaultRunInstruction: instruction,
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

  const filled = saved.aboutMe.trim() !== '' || saved.criteria.length > 0;

  return (
    <details open={!filled}>
      <summary>
        About me &amp; criteria{filled && ` · ${saved.criteria.length} criteria`}
      </summary>

      {state.status === 'unreadable' && (
        <p role="alert">
          Your saved details could not be read and were left unchanged. Saving replaces them with what you enter
          here.
        </p>
      )}

      <label>
        About me — one fact per line (skills, experience, where you live and can work, citizenship)
        <br />
        <textarea
          value={aboutMe}
          onChange={(event) => setAboutMe(event.target.value)}
          maxLength={MAX_ABOUT_ME}
          rows={6}
          placeholder={'5 years of TypeScript and Node.js\nLive in Uruguay, Uruguayan citizen\nNo security clearance'}
        />
      </label>
      <small>
        {aboutMe.length}/{MAX_ABOUT_ME}
      </small>

      <fieldset>
        <legend>My criteria for a suitable job</legend>
        {rows.map((row) => (
          <div key={row.key}>
            <input
              type="text"
              value={row.text}
              onChange={(event) => updateRow(row.key, { text: event.target.value })}
              maxLength={MAX_CRITERION}
              placeholder="Remote work from Uruguay is allowed"
              aria-label="Criterion"
              readOnly={row.rule !== undefined}
              title={row.rule && 'Checked by a rule, without a model; its text cannot be changed.'}
            />{' '}
            {row.rule && <small>checked by rule </small>}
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
            </select>{' '}
            <button type="button" onClick={() => setRows((current) => current.filter((r) => r.key !== row.key))}>
              Remove
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={() => setRows((current) => [...current, { key: nextKey++, text: '', importance: 'important' }])}
          disabled={rows.length >= MAX_CRITERIA}
        >
          Add criterion
        </button>{' '}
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
      </fieldset>

      <label>
        Default instruction for every analysis (optional)
        <br />
        <textarea
          value={instruction}
          onChange={(event) => setInstruction(event.target.value)}
          maxLength={MAX_RUN_INSTRUCTION_LENGTH}
          rows={3}
          placeholder="Point out security clearance, citizenship and residency requirements."
        />
      </label>
      <small>
        {instruction.length}/{MAX_RUN_INSTRUCTION_LENGTH}
      </small>

      <p>
        <button type="button" onClick={() => void save()} disabled={!dirty}>
          Save
        </button>{' '}
        {message && <span role="status">{message}</span>}
      </p>
      <p>
        <small>Stored only in this browser. It is used in the fit check, coming next.</small>
      </p>
    </details>
  );
}
