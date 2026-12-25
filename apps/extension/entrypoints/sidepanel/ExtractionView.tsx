import { Fragment } from 'react';
import { postingLanguage, type EligibilityKind, type JobExtraction } from '@sabiobra/job-analyzer';

const ELIGIBILITY_LABELS: Record<EligibilityKind, string> = {
  hiring_location: 'Hiring location',
  relocation: 'Relocation',
  work_authorization: 'Work authorization',
  visa_sponsorship: 'Visa sponsorship',
  citizenship: 'Citizenship',
  residency: 'Residency',
  security_clearance: 'Security clearance',
  export_control: 'Export control',
  other: 'Other condition',
};

/** The facts, eligibility conditions and requirements extracted from the posting, with their sources. */
export function ExtractionView(props: { extraction: JobExtraction }) {
  const { title, company, workMode, location, employmentType, schedule, salary, eligibility, requirements } = props.extraction;
  const facts = [
    ['Company', company],
    ['Location', location],
    ['Employment', employmentType],
    ['Schedule', schedule],
    ['Salary', salary],
  ] as const;
  const language = postingLanguage(props.extraction);
  return (
    <div>
      <h2>{title ? title.text : 'Job title not stated'}</h2>
      {title && <Sources ids={title.sourceBlockIds} />}
      <dl>
        <dt>Work mode</dt>
        <dd>
          {workMode ? (
            <>
              {workMode.modes.join(', ')} <Sources ids={workMode.sourceBlockIds} />
            </>
          ) : (
            'Not stated'
          )}
        </dd>
        {facts.map(([label, fact]) => (
          <Fragment key={label}>
            <dt>{label}</dt>
            <dd>
              {fact ? (
                <>
                  {fact.text} <Sources ids={fact.sourceBlockIds} />
                </>
              ) : (
                'Not stated'
              )}
            </dd>
          </Fragment>
        ))}
        {/* Found by code from the posting's words; the fit check reads it when no language is named. */}
        <dt>Language</dt>
        <dd>{language === null ? 'Not clear' : `${language}, of the posting`}</dd>
      </dl>
      <h3>Eligibility</h3>
      {eligibility.length === 0 ? (
        <p>No legal or geographic conditions stated.</p>
      ) : (
        <ul>
          {eligibility.map((condition, index) => (
            // The model's lists have no stable IDs; the order never changes after rendering.
            <li key={index}>
              <strong>{ELIGIBILITY_LABELS[condition.kind]}</strong> {condition.text} <Sources ids={condition.sourceBlockIds} />
            </li>
          ))}
        </ul>
      )}
      <h3>Requirements ({requirements.length})</h3>
      <ul>
        {requirements.map((requirement, index) => (
          <li key={index}>
            <strong>{requirement.importance}</strong> <small>{requirement.category}</small> {requirement.text}{' '}
            <Sources ids={requirement.sourceBlockIds} />
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Sources({ ids }: { ids: string[] }) {
  return <small>(source: {ids.join(', ')})</small>;
}
