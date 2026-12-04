import {
  eligibilityRefs,
  sourceBlockIdsOf,
  type CriterionStatus,
  type EligibilityStatus,
  type MatchStatus,
  type RequirementImportance,
  type Verdict,
} from '@sabiobra/job-analyzer';
import type { FitReport } from '@/utils/check-fit';
import { ELIGIBILITY_LINE, fitSummary, type CriterionLine } from '@/utils/fit-summary';
import { ExtractionView, Sources } from './ExtractionView';
import './fit-report.css';

const VERDICTS: Record<Verdict, { text: string; tone: string }> = {
  not_a_fit: { text: '✗ Not a fit', tone: 'fit-red' },
  check_first: { text: '? Check before applying', tone: 'fit-yellow' },
  fits: { text: '✓ Fits your criteria', tone: 'fit-green' },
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
  { status: 'not_evidenced', heading: 'Not shown in About me' },
  { status: 'partial', heading: 'Partly shown' },
  { status: 'matched', heading: 'Shown in About me' },
  { status: 'unknown', heading: 'Cannot tell from About me' },
];

const IMPORTANCE_ORDER: Record<RequirementImportance, number> = { required: 0, preferred: 1, unclear: 2 };

/** A short verdict with coloured lists to read at a glance; the full breakdown is collapsed below. */
export function FitReportView({ report }: { report: FitReport }) {
  const { extraction, verdict, score } = report;
  const summary = fitSummary(report);
  const verdictView = verdict === null ? null : VERDICTS[verdict.verdict];
  return (
    <div>
      <h2>{extraction.title?.text ?? 'Job title not stated'}</h2>
      {verdictView === null ? (
        <p className="fit-verdict fit-neutral">No verdict: add About me or criteria above.</p>
      ) : (
        <p role="status" className={`fit-verdict ${verdictView.tone}`}>
          {verdictView.text}
          {score?.score != null && <> · skills {score.score}/100</>}
        </p>
      )}

      {(summary.notMet.length > 0 || summary.missingRequired.length > 0) && (
        <div className="fit-group fit-red">
          <h3>✗ Doesn't fit</h3>
          <ul>
            {summary.notMet.map((item) => (
              <CriterionItem key={`${item.criterion}|${item.quote}`} item={item} />
            ))}
            {summary.missingRequired.length > 0 && (
              <li className="fit-reason">
                Missing skills: {summary.missingRequired.join('; ')}
              </li>
            )}
          </ul>
        </div>
      )}

      {summary.unclear.length > 0 && (
        <div className="fit-group fit-yellow">
          <h3>? Not stated or unclear</h3>
          <ul>
            {summary.unclear.map((item) => (
              <CriterionItem key={`${item.criterion}|${item.quote}`} item={item} />
            ))}
          </ul>
        </div>
      )}

      {summary.met.length > 0 && (
        <div className="fit-group fit-green">
          <h3>✓ Fits</h3>
          <p>{summary.met.join(' · ')}</p>
        </div>
      )}

      <details>
        <summary>Details</summary>
        <EligibilityDetails report={report} />
        <CriteriaDetails report={report} />
        <SkillsMatch report={report} />
        <h3>Job</h3>
        <ExtractionView extraction={extraction} />
      </details>
    </div>
  );
}

/** One short line, as large as the heading; the criterion shows on hover. */
function CriterionItem({ item }: { item: CriterionLine }) {
  return (
    <li className="fit-reason" title={item.criterion}>
      {item.dealbreaker && (
        <span className="fit-tag" title="Dealbreaker" aria-label="Dealbreaker">
          ⛔{' '}
        </span>
      )}
      {/* The job's own words when there are some: they were checked against the job, the reason was not. */}
      {item.quote !== '' ? `“${item.quote}”` : item.reason !== '' ? item.reason : item.criterion}
      {/* For a condition the reason names About me facts, written by code, not by the model. */}
      {item.criterion === ELIGIBILITY_LINE && item.quote !== '' && (
        <>
          {' '}
          <small>— {item.reason}</small>
        </>
      )}
    </li>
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
                  <small>About me: {check.factIds.map((id) => factText.get(id)).join(' · ')}</small>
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
            : 'Fill in About me above to match the requirements.'}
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
        <small>An index of how much of the job your About me shows, not a hiring probability.</small>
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
                  <strong>{requirement.importance}</strong> {requirement.text}{' '}
                  <Sources ids={requirement.sourceBlockIds} />
                  {match && match.factIds.length > 0 && (
                    <>
                      <br />
                      <small>About me: {match.factIds.map((id) => factText.get(id)).join(' · ')}</small>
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
