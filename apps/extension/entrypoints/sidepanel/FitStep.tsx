import { type ReactNode, type RefObject, useRef } from 'react';
import type { Verdict } from '@sabiobra/job-analyzer';
import { Tooltip } from '@/components/Tooltip';
import type { FitReport } from '@/utils/check-fit';
import {
  type CheckItem,
  type CheckSection,
  type CheckStatus,
  type CriteriaGroup,
  fitChecks,
  MARK_ORDER,
  type Mark as CheckMark,
  type SkillsCheck,
  type SoftMark,
} from '@/utils/fit-checks';
import { type FitHighlight, fitHighlights } from '@/utils/fit-highlights';
import { type FitOverall, fitOverall } from '@/utils/fit-overall';
import { ExtractionView, Sources } from './ExtractionView';
import { TimelineStep, type Mark } from './Timeline';

const VERDICTS: Record<Verdict, { text: string; mark: Mark }> = {
  not_a_fit: { text: 'Not a fit', mark: 'not-fit' },
  check_first: { text: 'Check before applying', mark: 'check' },
  fits: { text: 'Fits your criteria', mark: 'fits' },
};

const STATUS_TEXT: Record<CheckStatus | SoftMark, string> = {
  met: 'met',
  not_met: 'not met',
  unclear: 'unclear',
  not_checked: 'not checked',
  gap: 'gap',
  no_bonus: 'nice to have',
};

/** What each level means for the verdict and the score, under its name. */
const GROUP_HINT: Record<CriteriaGroup['level'], string> = {
  dealbreaker: 'decides the verdict',
  important: 'lowers the score',
  nice_to_have: 'a small plus',
};

/**
 * The Fit step: the verdict, then one line per check (eligibility, criteria, skills) with its
 * counts. The check that decides the verdict is open; the job's details close the step.
 */
export function FitStep(props: { report: FitReport; notWritten?: string[]; last: boolean }) {
  const { report, notWritten = [], last } = props;
  const { extraction, verdict } = report;
  const checks = fitChecks(report);
  const overall = fitOverall(report);
  const view = verdict === null ? null : VERDICTS[verdict.verdict];
  const highlights = view === null ? [] : fitHighlights(checks);
  const lines = {
    eligibility: useRef<HTMLDetailsElement>(null),
    criteria: useRef<HTMLDetailsElement>(null),
    skills: useRef<HTMLDetailsElement>(null),
  };
  // A key point opens the check it comes from and brings it into view.
  const openLine = (section: FitHighlight['section']) => {
    const line = lines[section].current;
    if (line === null) return;
    line.open = true;
    line.scrollIntoView({ block: 'nearest' });
    line.querySelector('summary')?.focus();
  };
  return (
    <TimelineStep mark={view?.mark ?? 'idle'} title="Fit" last={last}>
      {view === null ? (
        <p className="note">No verdict: add a background in Profile, or criteria to the skill.</p>
      ) : (
        <div className="fit-head">
          <FitRing overall={overall} mark={view.mark} />
          <div className="fit-head-text">
            <span className={`verdict-text verdict-${view.mark}`} role="status">
              {view.text}
            </span>
            <RingLegend counts={overall.counts} />
          </div>
        </div>
      )}
      {highlights.length > 0 && <KeyPoints highlights={highlights} onOpen={openLine} />}
      {checks.stop !== null && (checks.stop.after !== null || notWritten.length > 0) && (
        <div className="stop">
          {checks.stop.after !== null && <p className="check-note">{checks.stop.after}</p>}
          {notWritten.length > 0 && (
            <p className="check-note">
              No {notWritten.join(', ')} written: this skill stops when the job is not a fit. Turn off “Stop when the job is not a
              fit” in the skill to write {notWritten.length === 1 ? 'it' : 'them'} anyway.
            </p>
          )}
        </div>
      )}
      {(checks.eligibility !== null || checks.criteria !== null || checks.skills !== null) && (
        <div className="checks">
          {checks.eligibility !== null && (
            <Check label="Eligibility" section={checks.eligibility} open={checks.open === 'eligibility'} line={lines.eligibility}>
              <Items items={checks.eligibility.items} quoted />
            </Check>
          )}
          {checks.criteria !== null && (
            <Check label="Criteria" section={checks.criteria} open={checks.open === 'criteria'} line={lines.criteria}>
              {(checks.criteria.groups ?? []).map((group) => (
                <div key={group.level} className="check-group">
                  <p className="check-group-head">
                    <span className="check-group-name">{group.label}</span> {GROUP_HINT[group.level]}
                  </p>
                  <Items items={group.items} grouped />
                </div>
              ))}
              <p className="check-note">
                Only dealbreakers decide the verdict; important and nice to have lower the score. Reasons are written by the
                model; check them against the sources.
              </p>
            </Check>
          )}
          {checks.skills !== null && (
            <SkillsLine skills={checks.skills} open={checks.open === 'skills'} line={lines.skills}>
              <SkillsBody skills={checks.skills} />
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
function Check(props: {
  label: string;
  section: CheckSection;
  open: boolean;
  line: RefObject<HTMLDetailsElement | null>;
  children: ReactNode;
}) {
  const { label, section, open, line, children } = props;
  return (
    <details className="check" open={open} ref={line}>
      <summary className="check-head">
        <StatusIcon status={section.soft ?? section.status} />
        <span className="check-label">{label}</span>
        <span className="check-sum">{section.summary}</span>
        <Chevron />
      </summary>
      <div className="check-body">{children}</div>
    </details>
  );
}

function SkillsLine(props: {
  skills: SkillsCheck;
  open: boolean;
  line: RefObject<HTMLDetailsElement | null>;
  children: ReactNode;
}) {
  const { skills, open, line, children } = props;
  return (
    <details className="check" open={open} ref={line}>
      <summary className="check-head">
        {/* Soft marks only: the skills never decide the verdict. Not matched keeps an empty mark. */}
        {skills.skipped ? <span className="status status-neutral" aria-hidden="true" /> : <StatusIcon status={skills.mark} />}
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
              {skills.note !== null && <span>· {skills.note}</span>}
            </>
          )}
        </span>
        <Chevron />
      </summary>
      <div className="check-body">{children}</div>
    </details>
  );
}

/**
 * Two to four key points under the verdict, picked by code (canvas page "Workspace"): each names
 * where it comes from and opens that check.
 */
function KeyPoints(props: { highlights: FitHighlight[]; onOpen: (section: FitHighlight['section']) => void }) {
  return (
    <ul className="key-points" aria-label="Key points">
      {props.highlights.map(({ item, section, where }) => (
        <li key={`${section}-${item.id}`}>
          <button type="button" className="key-point" onClick={() => props.onOpen(section)}>
            <StatusIcon status={item.soft ?? item.status} />
            <span className="key-point-text">
              <strong>{section === 'eligibility' ? `“${item.title}”` : item.title}</strong>
              {item.soft !== undefined && (
                <small className={`check-soft soft-${item.soft.replace('_', '-')}`}> {STATUS_TEXT[item.soft]}</small>
              )}{' '}
              <span className="key-point-detail">{item.quote !== '' ? `“${item.quote}”` : item.detail}</span>
            </span>
            <span className="key-point-where">{where}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** The level is said by the group's name; a soft mark is said in words next to the title. */
function Items({ items, quoted = false, grouped = false }: { items: CheckItem[]; quoted?: boolean; grouped?: boolean }) {
  if (items.length === 0) return <p className="check-note">The job states none.</p>;
  return (
    <ul className="check-items">
      {items.map((item) => (
        <li key={item.id} className="check-item">
          <StatusIcon status={item.soft ?? item.status} />
          <div>
            <Tooltip text={item.full ?? null}>
              <strong>{quoted ? `“${item.title}”` : item.title}</strong>
            </Tooltip>
            {item.soft !== undefined && (
              <small className={`check-soft soft-${item.soft.replace('_', '-')}`}> {STATUS_TEXT[item.soft]}</small>
            )}
            {item.tag !== undefined && !grouped && <small className="check-tag"> · {item.tag}</small>}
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
function StatusIcon({ status }: { status: CheckStatus | SoftMark }) {
  const path = {
    met: 'M3.5 7.2l2.3 2.3 4.7-5',
    unclear: 'M5.2 5.2a1.9 1.9 0 1 1 2.6 1.8c-.5.2-.8.6-.8 1.1v.4M7 10.6v.1',
    not_met: 'M4.5 4.5l5 5M9.5 4.5l-5 5',
    not_checked: 'M4.5 7h5',
    gap: 'M4.5 7h5',
    no_bonus: 'M4.5 7h5',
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

/** The ring's marks in the panel's order, as the lines show them; the colour class of each segment follows. */
const RING: { status: CheckMark; label: string }[] = MARK_ORDER.map(([status, label]) => ({
  status,
  label: status === 'not_checked' ? 'skipped' : label,
}));

/** The legend's entries: a gap and a no bonus only when the run has them, the rest always. */
const legendOf = (counts: FitOverall['counts']) =>
  RING.filter(({ status }) => (status !== 'gap' && status !== 'no_bonus') || counts[status] > 0);

/**
 * Every check of the run as a ring, a segment per status in proportion to its count, and the
 * overall score in its middle in the verdict's colour (canvas page "Workspace").
 */
function FitRing(props: { overall: FitOverall; mark: Mark }) {
  const { overall, mark } = props;
  const total = RING.reduce((sum, { status }) => sum + overall.counts[status], 0);
  const shown = RING.filter(({ status }) => overall.counts[status] > 0);
  // A thin gap between segments, none when one status fills the ring.
  const gap = shown.length > 1 ? 1.2 : 0;
  let start = 0;
  const segments = shown.map(({ status }) => {
    const length = (overall.counts[status] / total) * 100;
    const segment = { status, offset: start, length: Math.max(length - gap, 0.5) };
    start += length;
    return segment;
  });
  const label = `${overall.score === null ? 'No score' : `Score ${overall.score} of 100`}: ${legendOf(overall.counts)
    .map(({ status, label: name }) => `${overall.counts[status]} ${name}`)
    .join(', ')}`;
  return (
    <div className="fit-ring" role="img" aria-label={label}>
      <svg width="88" height="88" viewBox="0 0 88 88" aria-hidden="true">
        <circle className="ring-track" cx="44" cy="44" r="37" />
        <g transform="rotate(-90 44 44)">
          {segments.map(({ status, offset, length }) => (
            <circle
              key={status}
              className={`ring-segment ring-${status.replace('_', '-')}`}
              cx="44"
              cy="44"
              r="37"
              pathLength={100}
              strokeDasharray={`${length} 100`}
              strokeDashoffset={-offset}
            />
          ))}
        </g>
      </svg>
      <span className={`ring-score verdict-${mark}`}>{overall.score ?? '–'}</span>
    </div>
  );
}

function RingLegend(props: { counts: FitOverall['counts'] }) {
  return (
    <ul className="ring-legend">
      {legendOf(props.counts).map(({ status, label }) => (
        <li key={status}>
          <span className={`ring-key ring-${status.replace('_', '-')}`} aria-hidden="true" />
          {props.counts[status]} {label}
        </li>
      ))}
    </ul>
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

/** The requirements as items, not met first, and what the score means. */
function SkillsBody({ skills }: { skills: SkillsCheck }) {
  if (skills.skipped) {
    return <p className="check-note">Not matched: an eligibility condition or a dealbreaker is not met.</p>;
  }
  return (
    <>
      <Items items={skills.items} />
      <p className="check-note">
        {skills.score === null ? 'Not enough data for a score' : `Score ${skills.score} / 100`}, assessed on{' '}
        {Math.round(skills.coverage * 100)}% of the requirements by weight: how much of the job your background shows, not a
        hiring probability.
      </p>
    </>
  );
}
