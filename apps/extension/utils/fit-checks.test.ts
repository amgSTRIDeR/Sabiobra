import { describe, expect, it } from 'vitest';
import type { JobExtraction } from '@sabiobra/job-analyzer';
import type { FitReport } from './check-fit';
import { fitChecks } from './fit-checks';

const requirement = (text: string, importance: 'required' | 'preferred') => ({
  text,
  importance,
  category: 'skill' as const,
  sourceBlockIds: ['b3'],
});

const extraction: JobExtraction = {
  title: { text: 'Product Delivery Manager (QA)', sourceBlockIds: ['b1'] },
  company: null,
  workMode: null,
  location: { text: 'Remote, LATAM', sourceBlockIds: ['b2'] },
  employmentType: null,
  schedule: null,
  salary: null,
  eligibility: [{ kind: 'hiring_location', text: 'Remote, LATAM only', sourceBlockIds: ['b2'] }],
  requirements: [requirement('TypeScript', 'required'), requirement('Kafka', 'required'), requirement('Go', 'preferred')],
};

const report: FitReport = {
  extraction,
  facts: [
    { id: 'f1', text: 'Location: Lima, Peru' },
    { id: 'f2', text: 'TypeScript, 6 years' },
  ],
  eligibility: [{ id: 'e1', status: 'meets', factIds: ['f1'] }],
  matches: [
    { id: 'r1', status: 'matched', factIds: ['f2'] },
    { id: 'r2', status: 'not_evidenced', factIds: [] },
    { id: 'r3', status: 'not_evidenced', factIds: [] },
  ],
  matchSkipped: false,
  score: { score: 50, coverage: 1 },
  criteria: [
    { title: 'Contractor or B2B', text: 'Contractor or B2B engagement is possible', importance: 'dealbreaker' },
    { text: 'No relocation', importance: 'dealbreaker' },
    { title: 'Salary stated', text: 'The posting states the salary', importance: 'nice_to_have' },
  ],
  criteriaResults: [
    { id: 'c1', status: 'unclear', sources: [], quote: '', reason: 'Contract type not stated.' },
    { id: 'c2', status: 'met', sources: ['eligibility'], quote: '', reason: 'No such condition.' },
    { id: 'c3', status: 'not_met', sources: ['location'], quote: 'Remote, LATAM', reason: 'No pay stated.' },
  ],
  verdict: { verdict: 'check_first', reasons: ['c1'] },
  usage: [],
};

describe('fitChecks', () => {
  const checks = fitChecks(report);

  it('sums up the eligibility conditions, naming each by the job words and the Background behind it', () => {
    expect(checks.eligibility).toEqual({
      status: 'met',
      summary: '1 met',
      items: [
        {
          id: 'e1',
          status: 'met',
          title: 'Remote, LATAM only',
          quote: '',
          detail: 'Background: Location: Lima, Peru',
          sourceBlockIds: ['b2'],
        },
      ],
    });
  });

  it('names criteria by their titles and levels, not met, met, then unclear, the line marked by the worst dealbreaker', () => {
    // A nice-to-have not met does not change the verdict: it is no bonus, not a cross on the line.
    expect(checks.criteria).toMatchObject({
      status: 'unclear',
      summary: '1 nice to have missed · 1 met · 1 unclear',
      items: [
        { id: 'c3', status: 'not_met', soft: 'no_bonus', title: 'Salary stated', quote: 'Remote, LATAM', tag: 'Nice to have' },
        { id: 'c2', status: 'met', title: 'No relocation', detail: 'No such condition.', tag: 'Dealbreaker' },
        {
          id: 'c1',
          status: 'unclear',
          title: 'Contractor or B2B',
          full: 'Contractor or B2B engagement is possible',
          detail: 'Contract type not stated.',
          tag: 'Dealbreaker',
        },
      ],
    });
    expect(checks.criteria?.items[1]).not.toHaveProperty('full');
    expect(checks.criteria).not.toHaveProperty('soft');
  });

  it('gives each topic a line, its criteria with their levels, a topic without criteria a quiet one', () => {
    expect(
      checks.topics?.map(({ topic, label, section, open }) => [
        topic,
        label,
        section?.summary ?? null,
        section?.items.map((item) => item.id) ?? [],
        open,
      ]),
    ).toEqual([
      ['format', 'Format', null, [], false],
      ['contract', 'Contract', '1 unclear', ['c1'], true],
      ['money', 'Money', '1 nice to have missed', ['c3'], false],
      ['schedule', 'Schedule', null, [], false],
      ['role', 'Role and company', null, [], false],
      ['other', 'Other', '1 met', ['c2'], false],
    ]);
    expect(checks.topics?.[1]?.section?.items[0]?.tag).toBe('Dealbreaker');
  });

  it('leaves Other out when no criterion is in it, and has no topics without criteria', () => {
    const own = fitChecks({ ...report, criteria: [report.criteria[0]!], criteriaResults: [report.criteriaResults[0]!] });
    expect(own.topics?.map(({ topic }) => topic)).toEqual(['format', 'contract', 'money', 'schedule', 'role']);
    expect(fitChecks({ ...report, criteria: [], criteriaResults: [] }).topics).toBeNull();
  });

  it('calls an important criterion not met a gap, and marks the line with it when no dealbreaker needs a look', () => {
    const gap = fitChecks({
      ...report,
      criteria: [
        { text: 'No relocation', importance: 'dealbreaker' },
        { title: 'Fully remote', text: 'Fully remote work', importance: 'important' },
        { title: 'Salary stated', text: 'The posting states the salary', importance: 'nice_to_have' },
      ],
      criteriaResults: [
        { id: 'c1', status: 'met', sources: [], quote: '', reason: '' },
        { id: 'c2', status: 'not_met', sources: [], quote: '2 office days', reason: '' },
        { id: 'c3', status: 'not_met', sources: [], quote: '', reason: '' },
      ],
      verdict: { verdict: 'fits', reasons: [] },
    });
    expect(gap.criteria).toMatchObject({
      status: 'met',
      soft: 'gap',
      summary: '1 gap · 1 nice to have missed · 1 met',
      items: [
        { id: 'c2', soft: 'gap' },
        { id: 'c3', soft: 'no_bonus' },
        { id: 'c1', status: 'met' },
      ],
    });
  });

  it('lists the requirements as items, gaps first and required before preferred, with the Background behind each', () => {
    expect(checks.skills).toEqual({
      score: 50,
      coverage: 1,
      missing: ['Kafka'],
      skipped: false,
      mark: 'gap',
      summary: '1 gap · 1 nice to have missed · 1 met',
      groups: expect.any(Array),
      items: [
        {
          id: 'r2',
          status: 'not_met',
          title: 'Kafka',
          quote: '',
          detail: 'Not in your background',
          tag: 'Required',
          soft: 'gap',
          sourceBlockIds: ['b3'],
        },
        {
          id: 'r3',
          status: 'not_met',
          title: 'Go',
          quote: '',
          detail: 'Not in your background',
          tag: 'Nice to have',
          soft: 'no_bonus',
          sourceBlockIds: ['b3'],
        },
        {
          id: 'r1',
          status: 'met',
          title: 'TypeScript',
          quote: '',
          detail: 'Background: TypeScript, 6 years',
          tag: 'Required',
          sourceBlockIds: ['b3'],
        },
      ],
    });
  });

  it('groups the requirements as Required and Nice to have, each in the order of statuses', () => {
    expect(checks.skills?.groups?.map((group) => [group.label, group.items.map((item) => item.id)])).toEqual([
      ['Required', ['r2', 'r1']],
      ['Nice to have', ['r3']],
    ]);
  });

  it('marks a partly shown requirement and one the Background cannot tell as unclear, each with its reason', () => {
    const partly = fitChecks({
      ...report,
      matches: [
        { id: 'r1', status: 'partial', factIds: ['f2'] },
        { id: 'r2', status: 'unknown', factIds: [] },
        { id: 'r3', status: 'matched', factIds: ['f2'] },
      ],
    });

    expect(partly.skills?.items).toMatchObject([
      { id: 'r3', status: 'met' },
      { id: 'r1', status: 'unclear', detail: 'Partly · Background: TypeScript, 6 years' },
      { id: 'r2', status: 'unclear', detail: 'Your background does not tell' },
    ]);
    expect(partly.skills).toMatchObject({ mark: 'unclear', summary: '1 met · 2 unclear' });
  });

  it('marks the skills softly, as they never decide the verdict: a gap, no bonus, unclear or met', () => {
    const skills = (statuses: ('matched' | 'not_evidenced' | 'partial')[]) =>
      fitChecks({ ...report, matches: statuses.map((status, index) => ({ id: `r${index + 1}`, status, factIds: [] })) }).skills;

    expect(skills(['matched', 'matched', 'not_evidenced'])).toMatchObject({
      mark: 'no_bonus',
      summary: '1 nice to have missed · 2 met',
    });
    expect(skills(['matched', 'matched', 'matched'])).toMatchObject({ mark: 'met', summary: '3 met' });
    expect(skills(['not_evidenced', 'partial', 'not_evidenced'])).toMatchObject({
      mark: 'gap',
      summary: '1 gap · 1 nice to have missed · 1 unclear',
    });
  });

  // Without Background the conditions are not checked; the panel says what to add (2026-12-25).
  it('asks for Background when the conditions could not be checked without it', () => {
    expect(checks.conditionsNeedBackground).toBe(false);
    expect(fitChecks({ ...report, facts: [], eligibility: [] }).conditionsNeedBackground).toBe(true);
  });

  it('opens the check that decides the verdict', () => {
    expect(checks.open).toBe('criteria');
    expect(fitChecks({ ...report, verdict: { verdict: 'not_a_fit', reasons: ['e1', 'c1'] } }).open).toBe('eligibility');
    expect(fitChecks({ ...report, verdict: { verdict: 'fits', reasons: [] } }).open).toBe('skills');
  });

  it('marks a failed or unknown condition, and says advice for an unknown place of hiring', () => {
    const failed = fitChecks({ ...report, eligibility: [{ id: 'e1', status: 'fails', factIds: ['f1'] }] });
    const unknown = fitChecks({ ...report, eligibility: [{ id: 'e1', status: 'unknown', factIds: [] }] });

    expect(failed.eligibility).toMatchObject({ status: 'not_met', summary: '1 not met' });
    expect(unknown.eligibility).toMatchObject({
      status: 'unclear',
      items: [{ detail: 'The posting does not say whether it hires where you live; ask the recruiter' }],
    });
  });

  it('says the job states no conditions, and leaves the eligibility out when it was not checked', () => {
    expect(
      fitChecks({ ...report, eligibility: [], extraction: { ...extraction, eligibility: [], location: null } }).eligibility,
    ).toEqual({ status: 'met', summary: 'none stated', items: [] });
    expect(fitChecks({ ...report, facts: [], eligibility: [] }).eligibility).toBeNull();
  });

  it('counts criteria left unchecked after a failed dealbreaker, and says when none were checked', () => {
    const stopped = fitChecks({
      ...report,
      criteriaResults: [
        { id: 'c1', status: 'not_met', sources: ['location'], quote: 'Remote, LATAM', reason: 'Employee only.' },
        { id: 'c2', status: 'not_checked', sources: [], quote: '', reason: '' },
        { id: 'c3', status: 'not_checked', sources: [], quote: '', reason: '' },
      ],
    });
    const none = fitChecks({
      ...report,
      criteriaResults: report.criteriaResults.map((result) => ({ ...result, status: 'not_checked' as const })),
    });

    expect(stopped.criteria).toMatchObject({ status: 'not_met', summary: '1 not met · 2 not checked' });
    expect(none.criteria).toMatchObject({ status: 'not_checked', summary: 'not checked' });
  });

  it('names what made the job not a fit and what was not checked after it', () => {
    const ruledOut = fitChecks({
      ...report,
      eligibility: [{ id: 'e1', status: 'fails', factIds: ['f1'] }],
      criteriaResults: report.criteriaResults.map((result) => ({ ...result, status: 'not_checked' as const })),
      matches: null,
      score: null,
      matchSkipped: true,
      verdict: { verdict: 'not_a_fit', reasons: ['e1'] },
    });
    const dealbreaker = fitChecks({
      ...report,
      criteriaResults: [
        { id: 'c1', status: 'not_met', sources: [], quote: 'Employees only', reason: '' },
        { id: 'c2', status: 'not_checked', sources: [], quote: '', reason: '' },
        { id: 'c3', status: 'not_checked', sources: [], quote: '', reason: '' },
      ],
      matches: null,
      score: null,
      matchSkipped: true,
      verdict: { verdict: 'not_a_fit', reasons: ['c1'] },
    });

    expect(ruledOut.stop).toEqual({
      reason: expect.objectContaining({ id: 'e1', title: 'Remote, LATAM only' }),
      after: 'Not checked after it: 3 criteria and the skills.',
    });
    expect(dealbreaker.stop).toEqual({
      reason: expect.objectContaining({ id: 'c1', title: 'Contractor or B2B', quote: 'Employees only' }),
      after: 'Not checked after it: 2 criteria and the skills.',
    });
    expect(checks.stop).toBeNull();
  });

  it('says nothing was left unchecked when the last check ruled the job out', () => {
    const last = fitChecks({
      ...report,
      criteriaResults: [
        { id: 'c1', status: 'met', sources: [], quote: '', reason: '' },
        { id: 'c2', status: 'met', sources: [], quote: '', reason: '' },
        { id: 'c3', status: 'not_met', sources: [], quote: '', reason: '' },
      ],
      verdict: { verdict: 'not_a_fit', reasons: ['c3'] },
    });

    expect(last.stop).toEqual({ reason: expect.objectContaining({ id: 'c3' }), after: null });
  });

  it('leaves out criteria and skills the run did not have, and says when matching was skipped', () => {
    const bare = fitChecks({ ...report, criteria: [], criteriaResults: [], matches: null, score: null });
    const skipped = fitChecks({ ...report, matches: null, score: null, matchSkipped: true });

    expect(bare).toMatchObject({ criteria: null, skills: null });
    expect(skipped.skills).toEqual({
      score: null,
      coverage: 0,
      missing: [],
      skipped: true,
      mark: 'not_checked',
      summary: 'not matched',
      groups: [],
      items: [],
    });
  });
});
