import {
  eligibilityRefs,
  sourceBlockIdsOf,
  type CriterionStatus,
  type EligibilityStatus,
  type MatchStatus,
  type RequirementImportance,
  type Verdict,
} from '@sabiobra/job-analyzer';
import { Tooltip } from '@/components/Tooltip';
import type { FitReport } from '@/utils/check-fit';
import { checkPoints, fitSummary } from '@/utils/fit-summary';
import { ExtractionView, Sources } from './ExtractionView';
import { TimelineStep, type Mark } from './Timeline';

const VERDICTS: Record<Verdict, { text: string; mark: Mark }> = {
  not_a_fit: { text: 'Not a fit', mark: 'not-fit' },
  check_first: { text: 'Check before applying', mark: 'check' },
  fits: { text: 'Fits your criteria', mark: 'fits' },
};

const CRITERION_STATUS_TEXT: Record<CriterionStatus, string> = {
  met: 'met',
  not_met: 'not met',
  unclear: 'unclear',
  not_checked: 'not checked',
};

const ELIGIBILITY_STATUS_TEXT: Record<EligibilityStatus, string> = {
  meets: 'met',
  fails: 'not met',
  unknown: 'unclear',
};

// Groups in the order the user acts on them: gaps first.
const MATCH_GROUPS: { status: MatchStatus; heading: string }[] = [
  { status: 'not_evidenced', heading: 'Not shown in your background' },
  { status: 'partial', heading: 'Partly shown' },
  { status: 'matched', heading: 'Shown in your background' },
  { status: 'unknown', heading: 'Cannot tell from your background' },
];

const IMPORTANCE_ORDER: Record<RequirementImportance, number> = { required: 0, preferred: 1, unclear: 2 };

/** The Fit step: the verdict with the skills score in a ring, the few points to check, and the details. */
export function FitStep({ report, last }: { report: FitReport; last: boolean }) {
  const { extraction, verdict, score } = report;
  const summary = fitSummary(report);
  const points = checkPoints(summary);
  const view = verdict === null ? null : VERDICTS[verdict.verdict];
  return (
    <TimelineStep mark={view?.mark ?? 'idle'} title="Fit" last={last}>
      {view === null ? (
        <p className="note">No verdict: add a background or criteria in settings.</p>
      ) : (
        <div className="verdict" role="status">
          {score?.score != null && <ScoreRing score={score.score} mark={view.mark} />}
          <span className={`verdict-text verdict-${view.mark}`}>{view.text}</span>
        </div>
      )}
      {points.length > 0 && (
        <ul className="points">
          {points.map((point) => (
            <li key={`${point.title}|${point.detail}`} className="point">
              <span className={`lamp lamp-${point.tone === 'not_a_fit' ? 'not-fit' : 'check'}`} aria-hidden="true" />
              <span>
                {/* A criterion named by its title shows its full text on hover, and in the details. */}
                <Tooltip text={point.full ?? null}>
                  <strong>{point.title}</strong>
                </Tooltip>{' '}
                {point.detail !== '' && <span className="muted">{point.detail}</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
      <details className="details">
        <summary>Fit details</summary>
        {summary.met.length > 0 && (
          <p>
            <strong>Fits:</strong> {summary.met.join(' · ')}
          </p>
        )}
        <EligibilityDetails report={report} />
        <CriteriaDetails report={report} />
        <SkillsMatch report={report} />
        <h3>Job</h3>
        <ExtractionView extraction={extraction} />
      </details>
    </TimelineStep>
  );
}

/** The skills score of 100 as a ring in the colour of the verdict. */
function ScoreRing({ score, mark }: { score: number; mark: Mark }) {
  return (
    <svg className="ring" width="64" height="64" viewBox="0 0 92 92" role="img" aria-label={`Skills ${score} of 100`}>
      <circle cx="46" cy="46" r="38" className="ring-track" />
      <circle
        cx="46"
        cy="46"
        r="38"
        className={`ring-arc ring-${mark}`}
        pathLength={100}
        strokeDasharray={`${score} 100`}
        transform="rotate(-90 46 46)"
      />
      <text x="46" y="54" textAnchor="middle" className="ring-score">
        {score}
      </text>
    </svg>
  );
}

function EligibilityDetails({ report }: { report: FitReport }) {
  const { extraction, eligibility, facts } = report;
  if (eligibility.length === 0) return null;
  const conditions = new Map(eligibilityRefs(extraction).map((ref) => [ref.id, ref.text]));
  const factText = new Map(facts.map((fact) => [fact.id, fact.text]));
  return (
    <>
      <h3>Eligibility</h3>
      <ul>
        {eligibility.map((check) => {
          const blocks = sourceBlockIdsOf(extraction, [check.id]);
          return (
            <li key={check.id}>
              <strong>{ELIGIBILITY_STATUS_TEXT[check.status]}</strong> “{conditions.get(check.id)}”{' '}
              {blocks.length > 0 && <Sources ids={blocks} />}
              {check.factIds.length > 0 && (
                <>
                  <br />
                  <small>Background: {check.factIds.map((id) => factText.get(id)).join(' · ')}</small>
                </>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}

function CriteriaDetails({ report }: { report: FitReport }) {
  const { extraction, criteria, criteriaResults } = report;
  if (criteriaResults.length === 0) return null;
  return (
    <>
      <h3>Your criteria</h3>
      <ul>
        {criteriaResults.map((result, index) => {
          const criterion = criteria[index];
          const blocks = sourceBlockIdsOf(extraction, result.sources);
          return (
            <li key={result.id}>
              <strong>{CRITERION_STATUS_TEXT[result.status]}</strong> <small>{criterion?.importance}</small>{' '}
              {criterion?.title !== undefined && <strong>{criterion.title}: </strong>}
              {criterion?.text}
              {result.quote !== '' && <> — “{result.quote}”</>}
              {result.reason !== '' && <> — {result.reason}</>} {blocks.length > 0 && <Sources ids={blocks} />}
            </li>
          );
        })}
      </ul>
      <p>
        <small>Reasons are written by the model; check them against the sources.</small>
      </p>
    </>
  );
}

function SkillsMatch({ report }: { report: FitReport }) {
  const { extraction, facts, matches, score } = report;
  if (matches === null || score === null) {
    return (
      <>
        <h3>Skills match</h3>
        <p>
          {report.matchSkipped
            ? 'Not matched: an eligibility condition or a dealbreaker is not met.'
            : 'Fill in your background in settings to match the requirements.'}
        </p>
      </>
    );
  }
  const factText = new Map(facts.map((fact) => [fact.id, fact.text]));
  const items = extraction.requirements
    .map((requirement, index) => ({ requirement, match: matches[index] }))
    .sort((a, b) => IMPORTANCE_ORDER[a.requirement.importance] - IMPORTANCE_ORDER[b.requirement.importance]);
  return (
    <>
      <h3>Skills match</h3>
      <p>
        {score.score === null ? (
          <>Not enough data for a score</>
        ) : (
          <>
            <strong>{score.score}</strong> / 100
          </>
        )}{' '}
        · assessed {Math.round(score.coverage * 100)}% of the requirements by weight
        <br />
        <small>An index of how much of the job your background shows, not a hiring probability.</small>
      </p>
      {MATCH_GROUPS.map(({ status, heading }) => {
        const group = items.filter((item) => item.match?.status === status);
        if (group.length === 0) return null;
        return (
          <div key={status}>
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
