import type { ReactNode } from 'react';
import type { MatchStatus, RequirementImportance, Verdict } from '@sabiobra/job-analyzer';
import { Tooltip } from '@/components/Tooltip';
import type { FitReport } from '@/utils/check-fit';
import { type CheckItem, type CheckSection, type CheckStatus, fitChecks, type SkillsCheck } from '@/utils/fit-checks';
import { ExtractionView, Sources } from './ExtractionView';
import { TimelineStep, type Mark } from './Timeline';

const VERDICTS: Record<Verdict, { text: string; mark: Mark }> = {
  not_a_fit: { text: 'Not a fit', mark: 'not-fit' },
  check_first: { text: 'Check before applying', mark: 'check' },
  fits: { text: 'Fits your criteria', mark: 'fits' },
};

const STATUS_TEXT: Record<CheckStatus, string> = {
  met: 'met',
  not_met: 'not met',
  unclear: 'unclear',
  not_checked: 'not checked',
};

// Groups in the order the user acts on them: gaps first.
const MATCH_GROUPS: { status: MatchStatus; heading: string }[] = [
  { status: 'not_evidenced', heading: 'Not shown in your background' },
  { status: 'partial', heading: 'Partly shown' },
  { status: 'matched', heading: 'Shown in your background' },
  { status: 'unknown', heading: 'Cannot tell from your background' },
];

const IMPORTANCE_ORDER: Record<RequirementImportance, number> = { required: 0, preferred: 1, unclear: 2 };

/**
 * The Fit step: the verdict, then one line per check (eligibility, criteria, skills) with its
 * counts. The check that decides the verdict is open; the job's details close the step.
 */
export function FitStep({ report, last }: { report: FitReport; last: boolean }) {
  const { extraction, verdict } = report;
  const checks = fitChecks(report);
  const view = verdict === null ? null : VERDICTS[verdict.verdict];
  return (
    <TimelineStep mark={view?.mark ?? 'idle'} title="Fit" last={last}>
      {view === null ? (
        <p className="note">No verdict: add a background or criteria in settings.</p>
      ) : (
        <div className="verdict" role="status">
          <span className={`verdict-lamp lamp-${view.mark}`} aria-hidden="true" />
          <span className={`verdict-text verdict-${view.mark}`}>{view.text}</span>
        </div>
      )}
      {(checks.eligibility !== null || checks.criteria !== null || checks.skills !== null) && (
        <div className="checks">
          {checks.eligibility !== null && (
            <Check label="Eligibility" section={checks.eligibility} open={checks.open === 'eligibility'}>
              <Items items={checks.eligibility.items} quoted />
            </Check>
          )}
          {checks.criteria !== null && (
            <Check label="Criteria" section={checks.criteria} open={checks.open === 'criteria'}>
              <Items items={checks.criteria.items} />
              <p className="check-note">Reasons are written by the model; check them against the sources.</p>
            </Check>
          )}
          {checks.skills !== null && (
            <SkillsLine skills={checks.skills} open={checks.open === 'skills'}>
              <SkillsMatch report={report} />
            </SkillsLine>
          )}
        </div>
      )}
      <details className="details">
        <summary>Job details</summary>
        <ExtractionView extraction={extraction} />
      </details>
    </TimelineStep>
  );
}

/** One check as a line that opens to its items. */
function Check(props: { label: string; section: CheckSection; open: boolean; children: ReactNode }) {
  const { label, section, open, children } = props;
  return (
    <details className="check" open={open}>
      <summary className="check-head">
        <StatusIcon status={section.status} />
        <span className="check-label">{label}</span>
        <span className="check-sum">{section.summary}</span>
        <Chevron />
      </summary>
      <div className="check-body">{children}</div>
    </details>
  );
}

function SkillsLine(props: { skills: SkillsCheck; open: boolean; children: ReactNode }) {
  const { skills, open, children } = props;
  return (
    <details className="check" open={open}>
      <summary className="check-head">
        {/* The skills score never decides the verdict, so it has no status colour. */}
        <span className="status status-neutral" aria-hidden="true" />
        <span className="check-label">Skills</span>
        <span className="check-sum">
          {skills.skipped ? (
            'not matched'
          ) : skills.score === null ? (
            'not enough data'
          ) : (
            <>
              <span className="meter" role="img" aria-label={`Skills ${skills.score} of 100`}>
                <span style={{ width: `${Math.max(skills.score, 3)}%` }} />
              </span>
              <span className="meter-score">{skills.score}</span>
              {skills.missing.length > 0 && <span>· {skills.missing.length} missing</span>}
            </>
          )}
        </span>
        <Chevron />
      </summary>
      <div className="check-body">{children}</div>
    </details>
  );
}

function Items({ items, quoted = false }: { items: CheckItem[]; quoted?: boolean }) {
  if (items.length === 0) return <p className="check-note">The job states none.</p>;
  return (
    <ul className="check-items">
      {items.map((item) => (
        <li key={item.id} className="check-item">
          <StatusIcon status={item.status} />
          <div>
            <Tooltip text={item.full ?? null}>
              <strong>{quoted ? `“${item.title}”` : item.title}</strong>
            </Tooltip>
            {item.importance === 'dealbreaker' && <small className="check-tag"> dealbreaker</small>}
            {(item.quote !== '' || item.detail !== '') && (
              <span className="check-detail">
                {item.quote !== '' && <>“{item.quote}”</>}
                {item.quote !== '' && item.detail !== '' && ' · '}
                {item.detail}
              </span>
            )}
            {item.sourceBlockIds.length > 0 && <Sources ids={item.sourceBlockIds} />}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** A status as a small round mark: a tick, a question, a cross or a dash, named for screen readers. */
function StatusIcon({ status }: { status: CheckStatus }) {
  const path = {
    met: 'M3.5 7.2l2.3 2.3 4.7-5',
    unclear: 'M5.2 5.2a1.9 1.9 0 1 1 2.6 1.8c-.5.2-.8.6-.8 1.1v.4M7 10.6v.1',
    not_met: 'M4.5 4.5l5 5M9.5 4.5l-5 5',
    not_checked: 'M4.5 7h5',
  }[status];
  return (
    <span className={`status status-${status.replace('_', '-')}`} role="img" aria-label={STATUS_TEXT[status]}>
      <svg
        width="12"
        height="12"
        viewBox="0 0 14 14"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.9}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d={path} />
      </svg>
    </span>
  );
}

function Chevron() {
  return (
    <svg
      className="check-chevron"
      width="12"
      height="12"
      viewBox="0 0 12 12"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4.5 2.5L8 6l-3.5 3.5" />
    </svg>
  );
}

/** The requirements grouped by how far the Background shows them, gaps first. */
function SkillsMatch({ report }: { report: FitReport }) {
  const { extraction, facts, matches, score } = report;
  if (matches === null || score === null) {
    return (
      <p className="check-note">
        {report.matchSkipped
          ? 'Not matched: an eligibility condition or a dealbreaker is not met.'
          : 'Fill in your background in settings to match the requirements.'}
      </p>
    );
  }
  const factText = new Map(facts.map((fact) => [fact.id, fact.text]));
  const items = extraction.requirements
    .map((requirement, index) => ({ requirement, match: matches[index] }))
    .sort((a, b) => IMPORTANCE_ORDER[a.requirement.importance] - IMPORTANCE_ORDER[b.requirement.importance]);
  return (
    <>
      <p className="check-note">
        {score.score === null ? 'Not enough data for a score' : `${score.score} / 100`} · assessed{' '}
        {Math.round(score.coverage * 100)}% of the requirements by weight. An index of how much of the job your background shows,
        not a hiring probability.
      </p>
      {MATCH_GROUPS.map(({ status, heading }) => {
        const group = items.filter((item) => item.match?.status === status);
        if (group.length === 0) return null;
        return (
          <div key={status} className="skill-group">
            <h4>
              {heading} ({group.length})
            </h4>
            <ul>
              {group.map(({ requirement, match }) => (
                <li key={match?.id}>
                  <strong>{requirement.importance}</strong> {requirement.text} <Sources ids={requirement.sourceBlockIds} />
                  {match && match.factIds.length > 0 && (
                    <>
                      <br />
                      <small>Background: {match.factIds.map((id) => factText.get(id)).join(' · ')}</small>
                    </>
                  )}
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </>
  );
}
