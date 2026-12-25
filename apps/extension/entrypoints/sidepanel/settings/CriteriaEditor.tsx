import { useEffect, useState } from 'react';
import type { CriterionImportance, CriterionRule, CriterionTopic, UserContext } from '@sabiobra/contracts';
import { IMPORTANCE_MARK, nextImportance } from '@/utils/criterion-importance';
import { CRITERION_TEMPLATES } from '@/utils/criterion-templates';
import { CRITERION_TOPICS, topicOf } from '@/utils/criterion-topics';
import { copyCriteria } from '@/utils/skill-criteria';

type Criteria = UserContext['criteria'];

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
  /** The topic the user chose, or a ready criterion's; saved with it. */
  topic?: CriterionTopic;
  /**
   * The topic it is shown under: picked from the words when the row is read or left, so a row does
   * not jump to another topic while the user types.
   */
  place: CriterionTopic;
}

let nextKey = 0;
const toRows = (criteria: Criteria): CriterionRow[] =>
  criteria.map((criterion) => ({ key: nextKey++, ...criterion, place: topicOf(criterion) }));
/** The criteria to save: an empty row is one being written, not a criterion. */
const toCriteria = (rows: CriterionRow[]): Criteria =>
  rows
    .filter((row) => row.text.trim() !== '')
    .map((row) => ({
      ...(row.title?.trim() && { title: row.title.trim() }),
      text: row.text.trim(),
      importance: row.importance,
      ...(row.rule && { rule: row.rule }),
      ...(row.topic && { topic: row.topic }),
    }));

/**
 * A skill's fit criteria (ADR 0011: moved here from Profile unchanged): text, optional title,
 * importance by bars, ready criteria, and a copy of another skill's criteria.
 */
export function CriteriaEditor(props: {
  criteria: Criteria;
  onChange: (criteria: Criteria) => void;
  /** The other skills that have criteria to copy. */
  others: { id: string; name: string; criteria: Criteria }[];
}) {
  const { criteria, onChange, others } = props;
  const [rows, setRows] = useState<CriterionRow[]>(() => toRows(criteria));

  // Saved, undone or replaced from outside: show those criteria; the rows' own edits come back unchanged.
  const outside = JSON.stringify(criteria);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the text stands for the criteria.
  useEffect(() => {
    if (JSON.stringify(toCriteria(rows)) !== outside) setRows(toRows(criteria));
  }, [outside]);

  const change = (next: CriterionRow[]) => {
    setRows(next);
    onChange(toCriteria(next));
  };
  const updateRow = (key: number, update: Partial<CriterionRow>) =>
    change(rows.map((row) => (row.key === key ? { ...row, ...update } : row)));
  // A ready criterion is offered until the list holds its text.
  const templates = CRITERION_TEMPLATES.filter((criterion) => !rows.some((row) => row.text.trim() === criterion.text));

  return (
    <>
      <p className="legend-hint">Checked when this skill checks fit. Click a level to change it.</p>
      {rows.length === 0 && <p>No criteria yet. Add your own, or a ready one below.</p>}
      {rows.length > 0 &&
        CRITERION_TOPICS.map(({ id, label }) => {
          const own = rows.filter((row) => row.place === id);
          // A topic without criteria stays as a quiet line; Other shows only when it holds one.
          if (own.length === 0 && id === 'other') return null;
          return (
            <div key={id} className="criteria-topic">
              <p className="topic-head">
                {label}
                {own.length === 0 && <small> · none</small>}
              </p>
              {own.map((row) => (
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
                      onBlur={() => updateRow(row.key, { place: topicOf(row) })}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') event.preventDefault();
                      }}
                      maxLength={MAX_CRITERION}
                      placeholder="Remote work from Poland is allowed"
                      aria-label="Criterion"
                      readOnly={row.rule !== undefined}
                      title={row.rule ? 'Checked by code, without a model; its text cannot be changed.' : undefined}
                    />
                    <select
                      className="criterion-topic"
                      value={row.place}
                      onChange={(event) => {
                        const topic = event.target.value as CriterionTopic;
                        updateRow(row.key, { topic, place: topic });
                      }}
                      aria-label="Topic"
                      title="Picked from the words; change it to show the criterion under another topic."
                    >
                      {CRITERION_TOPICS.map(({ id, label }) => (
                        <option key={id} value={id}>
                          {label}
                        </option>
                      ))}
                    </select>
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
                    onClick={() => change(rows.filter((r) => r.key !== row.key))}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          );
        })}
      <div className="actions">
        <button
          type="button"
          onClick={() => change([...rows, { key: nextKey++, text: '', importance: 'important', place: 'other' }])}
          disabled={rows.length >= MAX_CRITERIA}
        >
          Add criterion
        </button>
        {others.length > 0 && (
          <select
            aria-label="Copy criteria from a skill"
            value=""
            onChange={(event) => {
              const from = others.find((other) => other.id === event.target.value);
              if (from) change(toRows(copyCriteria(toCriteria(rows), from.criteria)));
            }}
            disabled={rows.length >= MAX_CRITERIA}
          >
            <option value="">Copy from a skill…</option>
            {others.map((other) => (
              <option key={other.id} value={other.id}>
                {other.name} ({other.criteria.length})
              </option>
            ))}
          </select>
        )}
      </div>
      {templates.length > 0 && (
        <div className="suggestions">
          <p className="legend-hint">Ready criteria, not in your list yet. Click one to add it.</p>
          {CRITERION_TOPICS.map(({ id, label }) => {
            const own = templates.filter((criterion) => topicOf(criterion) === id);
            return own.length === 0 ? null : (
              <div key={id} className="criteria-topic">
                <p className="topic-head">{label}</p>
                <div className="actions">
                  {own.map((criterion) => (
                    <button
                      key={criterion.text}
                      type="button"
                      className="suggestion"
                      onClick={() => change([...rows, { key: nextKey++, ...criterion, place: topicOf(criterion) }])}
                      disabled={rows.length >= MAX_CRITERIA}
                      title={`Adds "${criterion.text}" as ${IMPORTANCE_MARK[criterion.importance].label}${criterion.rule ? ', checked by code without a model' : ''}`}
                    >
                      {criterion.title}
                      <Bars count={IMPORTANCE_MARK[criterion.importance].bars} />
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </>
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
