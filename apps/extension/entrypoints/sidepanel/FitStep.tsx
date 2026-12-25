import { type ReactNode, type RefObject, useRef } from 'react';
import type { Verdict } from '@sabiobra/job-analyzer';
import { Tooltip } from '@/components/Tooltip';
import type { FitReport } from '@/utils/check-fit';
import {
  type CheckItem,
  type CheckSection,
  type CheckStatus,
  fitChecks,
  type SkillsCheck,
  type SoftMark,
} from '@/utils/fit-checks';
import { type FitReason, fitReason } from '@/utils/fit-reason';
import { fitSides, type SideScore } from '@/utils/fit-sides';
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

/**
 * The Fit step: the verdict, then two sides of lines (conditions and requirements, then criteria) with their
 * counts. The check that decides the verdict is open; the job's details close the step.
 */
export function FitStep(props: { report: FitReport; notWritten?: string[]; last: boolean }) {
  const { report, notWritten = [], last } = props;
  const { extraction, verdict } = report;
  const checks = fitChecks(report);
  const sides = fitSides(report);
  const view = verdict === null ? null : VERDICTS[verdict.verdict];
  const reason = fitReason(checks, verdict);
  const lines = {
    eligibility: useRef<HTMLDetailsElement>(null),
    criteria: useRef<HTMLDetailsElement>(null),
    skills: useRef<HTMLDetailsElement>(null),
  };
  // A key point opens the check it comes from and brings it into view.
  const openLine = (section: keyof typeof lines) => {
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
        // The conclusion as a block of its own, set apart from the sides that explain it.
        <section className={`verdict-box verdict-box-${view.mark}`} aria-label="Verdict">
          <span className={`verdict-text verdict-${view.mark}`} role="status">
            {view.text}
          </span>
          {reason !== null && <ReasonLine reason={reason} onOpen={openLine} />}
          {checks.stop !== null && (checks.stop.after !== null || notWritten.length > 0) && (
            <div className="stop">
              {checks.stop.after !== null && <p className="check-note">{checks.stop.after}</p>}
              {notWritten.length > 0 && (
                <p className="check-note">
                  No {notWritten.join(', ')} written: this skill stops when the job is not a fit. Turn off “Stop when the job is
                  not a fit” in the skill to write {notWritten.length === 1 ? 'it' : 'them'} anyway.
                </p>
              )}
            </div>
          )}
        </section>
      )}
      {(checks.eligibility !== null || checks.skills !== null || (view !== null && checks.conditionsNeedBackground)) && (
        <Side
          title="Can you get it"
          hint="Their conditions and requirements, against your Background"
          score={sides.get}
          note={
            checks.conditionsNeedBackground
              ? 'Conditions are not checked without a Background: add your citizenship, work authorization and whether you would relocate in Profile.'
              : undefined
          }
        >
          {checks.eligibility !== null && (
            <Check label="Conditions" section={checks.eligibility} open={checks.open === 'eligibility'} line={lines.eligibility}>
              <Items items={checks.eligibility.items} quoted />
            </Check>
          )}
          {checks.skills !== null && (
            <SkillsLine skills={checks.skills} open={checks.open === 'skills'} line={lines.skills}>
              <SkillsBody skills={checks.skills} />
            </SkillsLine>
          )}
        </Side>
      )}
      {checks.topics !== null && (
        <Side
          title="Does it suit you"
          hint="Your criteria, against the posting, by topic"
          score={sides.suit}
          note="Only dealbreakers decide the verdict; important and nice to have lower the score. Reasons are written by the model; check them against the sources."
        >
          {checks.topics.map(({ topic, label, section, open }) =>
            section === null ? (
              // A topic without criteria stays as a quiet line, so the user sees what is not asked.
              <div key={topic} className="check check-quiet">
                <div className="check-head">
                  <span className="status status-none" aria-hidden="true" />
                  <span className="check-label">{label}</span>
                  <span className="check-sum">no criteria</span>
                </div>
              </div>
            ) : (
              <Check key={topic} label={label} section={section} open={open} line={open ? lines.criteria : undefined}>
                <Items items={section.items} />
              </Check>
            ),
          )}
        </Side>
      )}
      <details className="details">
        <summary>Job details</summary>
        <ExtractionView extraction={extraction} />
      </details>
    </TimelineStep>
  );
}

/**
 * One side of the fit (canvas page "Fit: two sides"): a question, what it compares, its score as a
 * neutral bar, never in the verdict's colour, then its lines.
 */
function Side(props: { title: string; hint: string; score: SideScore; note?: string | undefined; children?: ReactNode }) {
  const { title, hint, score, note, children } = props;
  return (
    <section className="side" aria-label={title}>
      <div className="side-head">
        <div className="side-text">
          <h4 className="side-title">{title}</h4>
          <span className="side-hint">{hint}</span>
        </div>
        {score.score === null ? (
          <span className="side-none">not scored</span>
        ) : (
          <>
            <span className="meter" role="img" aria-label={`${title}: ${score.score} of 100`}>
              <span style={{ width: `${Math.max(score.score, 3)}%` }} />
            </span>
            <span className="meter-score">{score.score}</span>
          </>
        )}
      </div>
      <div className="checks">{children}</div>
      {note !== undefined && <p className="check-note side-note">{note}</p>}
    </section>
  );
}

/** One check as a line that opens to its items. */
function Check(props: {
  label: string;
  section: CheckSection;
  open: boolean;
  line?: RefObject<HTMLDetailsElement | null> | undefined;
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
        <span className="check-label">Requirements</span>
        <span className="check-sum">{skills.summary}</span>
        <Chevron />
      </summary>
      <div className="check-body">{children}</div>
    </details>
  );
}

/**
 * What decides the verdict, in one line under it (canvas page "Fit: two sides", R1): a click opens
 * its line in its side; a job that fits gets a quiet line.
 */
function ReasonLine(props: { reason: FitReason; onOpen: (section: 'eligibility' | 'criteria') => void }) {
  const { reason, onOpen } = props;
  if ('quiet' in reason) return <p className="reason-quiet">{reason.quiet}</p>;
  const { item, section, where, more } = reason;
  return (
    <button type="button" className="reason" onClick={() => onOpen(section)}>
      <StatusIcon status={item.soft ?? item.status} />
      <span className="reason-text">
        <strong>{section === 'eligibility' ? `“${item.title}”` : item.title}</strong>{' '}
        <span className="reason-detail">{item.quote !== '' ? `“${item.quote}”` : item.detail}</span>
        {more > 0 && <span className="reason-detail"> · and {more} more</span>}
      </span>
      <span className="reason-where">{where}</span>
    </button>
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
    return <p className="check-note">Not matched: a condition or a dealbreaker is not met.</p>;
  }
  return (
    <>
      {skills.groups.map((group) => (
        <div key={group.label} className="check-group">
          <p className="check-group-head">
            <span className="check-group-name">{group.label}</span> {group.hint}
          </p>
          <Items items={group.items} grouped />
        </div>
      ))}
      <p className="check-note">
        Assessed on {Math.round(skills.coverage * 100)}% of the requirements by weight. The score above is how much of the job
        your background shows, not a hiring probability.
      </p>
    </>
  );
}
