import { useEffect, useState } from 'react';
import {
  EMPTY_USER_CONTEXT,
  userContextSchema,
  type CriterionImportance,
  type CriterionRule,
  type UserContext,
} from '@sabiobra/contracts';
import { IMPORTANCE_MARK, nextImportance } from '@/utils/criterion-importance';
import { CRITERION_TEMPLATES } from '@/utils/criterion-templates';
import type { UserContextState } from '@/hooks/use-user-context';
import { repeats, factsFromText } from '@/utils/fact-list';
import { BackgroundTools } from './BackgroundTools';
import type { DocumentLibraryState } from './use-document-library';
import { FactList } from './FactList';

const MAX_ABOUT_ME = 4_000;
const MAX_CRITERIA = 20;
const MAX_CRITERION = 300;
const MAX_TITLE = 60;

interface CriterionRow {
  key: number;
  /** A short name shown in results; the model never sees it. */
  title?: string;
  text: string;
  importance: CriterionImportance;
  /** Set by a template; its text is fixed so that it keeps saying what the rule checks. */
  rule?: CriterionRule;
}

let nextKey = 0;
const toRows = (context: UserContext): CriterionRow[] => context.criteria.map((criterion) => ({ key: nextKey++, ...criterion }));

/** Settings → Profile → About me and criteria: what analysis sends to the model with the job. */
export function AboutMeEditor(props: {
  state: UserContextState;
  onSave: (context: UserContext) => Promise<void>;
  /** The files the model may read facts from. */
  library: DocumentLibraryState;
}) {
  const { state, onSave, library } = props;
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

  if (state.status === 'loading') return <p role="status">Loading your background…</p>;

  const draft: UserContext = {
    version: 2,
    aboutMe,
    criteria: rows
      .filter((row) => row.text.trim() !== '')
      .map((row) => ({
        ...(row.title?.trim() && { title: row.title.trim() }),
        text: row.text.trim(),
        importance: row.importance,
        ...(row.rule && { rule: row.rule }),
      })),
  };
  const repeatCount = repeats(factsFromText(aboutMe)).filter((earlier) => earlier !== null).length;
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved) || state.status === 'unreadable';
  // A ready criterion is offered until the list holds its text.
  const templates = CRITERION_TEMPLATES.filter((criterion) => !rows.some((row) => row.text.trim() === criterion.text));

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
    <section aria-labelledby="background-heading">
      <h2 id="background-heading">Background</h2>
      <p className="lead">
        What your skills should know, a fact per row: for jobs, your skills, experience, where you live and can work. Sent to the
        model with the page when a skill runs; stored only in this browser.
      </p>

      {state.status === 'unreadable' && (
        <p role="alert">
          Your saved details could not be read and were left unchanged. Saving replaces them with what you enter here.
        </p>
      )}

      <BackgroundTools value={aboutMe} maxLength={MAX_ABOUT_ME} onChange={setAboutMe} library={library} />
      <div className="field">
        <small>Enter starts the next fact.</small>
        <FactList
          value={aboutMe}
          onChange={setAboutMe}
          maxLength={MAX_ABOUT_ME}
          placeholder="5 years of TypeScript and Node.js"
        />
        <small className="counter">
          {aboutMe.length}/{MAX_ABOUT_ME}
          {repeatCount > 0 && ` · ${repeatCount} ${repeatCount === 1 ? 'repeat' : 'repeats'}`}
        </small>
      </div>

      <fieldset>
        <legend>Fit criteria</legend>
        <p className="legend-hint">Checked when a skill analyses the page. Click a level to change it.</p>
        {rows.length === 0 && <p>No criteria yet. Add your own, or a ready one below.</p>}
        {rows.map((row) => (
          <div key={row.key} className={row.importance === 'off' ? 'critbox off-row' : 'critbox'}>
            <div className="crit-text">
              <input
                type="text"
                className="criterion-title"
                value={row.title ?? ''}
                onChange={(event) => updateRow(row.key, { title: event.target.value })}
                maxLength={MAX_TITLE}
                placeholder="Title, optional"
                aria-label="Criterion title"
                title="A short name for results; the check reads only the criterion below it."
              />
              {/* One line of text that wraps, so a long criterion shows in full; Enter adds no line break. */}
              <textarea
                className="criterion-input"
                rows={1}
                value={row.text}
                onChange={(event) => updateRow(row.key, { text: event.target.value.replace(/\s*\n\s*/g, ' ') })}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') event.preventDefault();
                }}
                maxLength={MAX_CRITERION}
                placeholder="Remote work from Uruguay is allowed"
                aria-label="Criterion"
                readOnly={row.rule !== undefined}
                title={row.rule ? 'Checked by code, without a model; its text cannot be changed.' : undefined}
              />
            </div>
            <button
              type="button"
              className={`mark level mark-${IMPORTANCE_MARK[row.importance].bars}`}
              onClick={() => updateRow(row.key, { importance: nextImportance(row.importance) })}
              aria-label={`Importance: ${IMPORTANCE_MARK[row.importance].label}. Change`}
              title={`${IMPORTANCE_MARK[row.importance].label}: ${IMPORTANCE_MARK[row.importance].meaning}. Click to change`}
            >
              <Bars count={IMPORTANCE_MARK[row.importance].bars} />
              {IMPORTANCE_MARK[row.importance].label}
            </button>
            <button
              type="button"
              className="quiet icon"
              aria-label="Remove criterion"
              title="Remove"
              onClick={() => setRows((current) => current.filter((r) => r.key !== row.key))}
            >
              ×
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
        </div>
        {templates.length > 0 && (
          <div className="suggestions">
            <p className="legend-hint">Ready criteria, not in your list yet. Click one to add it.</p>
            <div className="actions">
              {templates.map((criterion) => (
                <button
                  key={criterion.text}
                  type="button"
                  className="suggestion"
                  onClick={() => setRows((current) => [...current, { key: nextKey++, ...criterion }])}
                  disabled={rows.length >= MAX_CRITERIA}
                  title={`Adds "${criterion.text}" as ${IMPORTANCE_MARK[criterion.importance].label}${criterion.rule ? ', checked by code without a model' : ''}`}
                >
                  {criterion.title}
                  <Bars count={IMPORTANCE_MARK[criterion.importance].bars} />
                </button>
              ))}
            </div>
          </div>
        )}
      </fieldset>

      <p>
        <button type="button" className="primary" onClick={() => void save()} disabled={!dirty}>
          Save
        </button>{' '}
        {message && <span role="status">{message}</span>}
      </p>
    </section>
  );
}

/** The importance mark: as many filled bars as the level is strong, out of three. */
function Bars(props: { count: number }) {
  return (
    <svg width="14" height="12" viewBox="0 0 14 12" aria-hidden="true">
      {[1, 2, 3].map((bar) => (
        <rect
          key={bar}
          x={(bar - 1) * 5}
          y={12 - bar * 4}
          width="3"
          height={bar * 4}
          rx="1"
          fill="currentColor"
          opacity={bar <= props.count ? 1 : 0.28}
        />
      ))}
    </svg>
  );
}
