import { describe, expect, it } from 'vitest';
import type { GenerateResult } from '@sabiobra/contracts';
import type { CriterionResult, EligibilityCheck, RequirementMatch } from '@sabiobra/job-analyzer';
import { criterionAnswerCheck, parseFitFixture, scoreFit } from './score-fit';

const source = ['b1'];

const json = {
  description: 'Test scenario',
  posting: 'backend-engineer',
  extraction: {
    title: { text: 'Backend Engineer', sourceBlockIds: source },
    company: null,
    workMode: { modes: ['remote'], sourceBlockIds: source },
    location: null,
    employmentType: null,
    schedule: null,
    salary: null,
    eligibility: [],
    requirements: [
      { text: '5+ years of TypeScript', importance: 'required', category: 'experience', sourceBlockIds: source },
      { text: 'Kafka', importance: 'preferred', category: 'skill', sourceBlockIds: source },
      { text: 'Clear writing', importance: 'required', category: 'skill', sourceBlockIds: source },
    ],
  },
  aboutMe: 'Experience: 3 years of TypeScript.\nWriting: technical blog.',
  matches: [
    { expected: 'partial', why: 'Fewer years' },
    { expected: 'not_evidenced', why: 'No Kafka fact' },
    { expected: ['matched', 'unknown'], why: 'A blog may or may not count' },
  ],
  eligibility: [],
  criteria: [
    { text: 'Remote work', importance: 'dealbreaker', expected: 'met', why: 'The job is remote' },
    { text: 'Salary stated', importance: 'important', expected: 'unclear', why: 'No salary' },
  ],
};
const fixture = parseFitFixture(json);

const match = (id: string, status: RequirementMatch['status']): RequirementMatch => ({ id, status, factIds: [] });
const result = (id: string, status: CriterionResult['status']): CriterionResult => ({
  id,
  status,
  sources: [],
  quote: '',
  reason: '',
});

describe('parseFitFixture', () => {
  it('needs exactly one expected match per extracted requirement', () => {
    const fewer = { ...json, matches: json.matches.slice(1) };

    expect(() => parseFitFixture(fewer)).toThrow(/one expected match per requirement/);
  });

  it('rejects an extraction the analyzer would not accept', () => {
    const invalid = { ...json, extraction: { ...json.extraction, requirements: [{ text: 'Go' }] } };

    expect(() => parseFitFixture(invalid)).toThrow();
  });
});

describe('scoreFit', () => {
  it('counts statuses as correct when they are one of the accepted ones', () => {
    const score = scoreFit(
      fixture,
      [match('r1', 'partial'), match('r2', 'not_evidenced'), match('r3', 'unknown')],
      [result('c1', 'met'), result('c2', 'unclear')],
      [],
    );

    expect(score.matches).toEqual({ expected: 3, correct: 3, wrong: [] });
    expect(score.criteria).toEqual({ expected: 2, correct: 2, wrong: [] });
  });

  it('names the labelled texts of wrong statuses with what was expected and what came back', () => {
    const score = scoreFit(
      fixture,
      [match('r1', 'matched'), match('r2', 'not_evidenced'), match('r3', 'not_evidenced')],
      [result('c1', 'unclear'), result('c2', 'unclear')],
      [],
    );

    expect(score.matches).toEqual({
      expected: 3,
      correct: 1,
      wrong: [
        { text: '5+ years of TypeScript', expected: 'partial', got: 'matched' },
        { text: 'Clear writing', expected: 'matched or unknown', got: 'not_evidenced' },
      ],
    });
    expect(score.criteria.wrong).toEqual([{ text: 'Remote work', expected: 'met', got: 'unclear' }]);
  });

  it('compares the fit score and verdict with those of the first accepted statuses', () => {
    const score = scoreFit(
      fixture,
      [match('r1', 'matched'), match('r2', 'not_evidenced'), match('r3', 'matched')],
      [result('c1', 'unclear'), result('c2', 'met')],
      [],
    );

    // Expected: (3 × 0.5 + 1 × 0 + 3 × 1) / 7 = 64; got: (3 + 0 + 3) / 7 = 86.
    expect(score.score).toEqual({ expected: 64, got: 86 });
    expect(score.verdict).toEqual({ expected: 'fits', got: 'check_first' });
  });

  // Where the model picked another accepted status, the verdict it leads to is the expected one.
  it('expects the verdict of an accepted status the model picked', () => {
    const either = parseFitFixture({
      ...json,
      criteria: [{ ...json.criteria[0], expected: ['unclear', 'not_met'] }, json.criteria[1]],
    });

    const matches = [match('r1', 'partial'), match('r2', 'not_evidenced'), match('r3', 'matched')];
    const score = scoreFit(either, matches, [result('c1', 'not_met'), result('c2', 'unclear')], []);

    expect(score.verdict).toEqual({ expected: 'not_a_fit', got: 'not_a_fit' });
  });
});

describe('eligibility in the fit eval', () => {
  const withLocation = {
    ...json,
    extraction: { ...json.extraction, location: { text: 'Remote (US only)', sourceBlockIds: source } },
    eligibility: [{ expected: ['fails', 'unknown'], why: 'US only, read as where it hires' }],
  };
  const check = (status: EligibilityCheck['status']): EligibilityCheck => ({ id: 'location', status, factIds: [] });
  const matches = [match('r1', 'partial'), match('r2', 'not_evidenced'), match('r3', 'matched')];

  it('needs exactly one expected check per condition the analyzer checks', () => {
    expect(() => parseFitFixture({ ...withLocation, eligibility: [] })).toThrow(/one expected check per condition/);
  });

  it('counts the checks and lets a failed condition decide the expected verdict', () => {
    const scenario = parseFitFixture(withLocation);

    const score = scoreFit(scenario, matches, [result('c1', 'met'), result('c2', 'unclear')], [check('meets')]);

    expect(score.eligibility).toEqual({
      expected: 1,
      correct: 0,
      wrong: [{ text: 'Remote (US only)', expected: 'fails or unknown', got: 'meets' }],
    });
    expect(score.verdict).toEqual({ expected: 'not_a_fit', got: 'fits' });
  });

  it('expects the verdict of an accepted check the model picked', () => {
    const score = scoreFit(
      parseFitFixture(withLocation),
      matches,
      [result('c1', 'met'), result('c2', 'unclear')],
      [check('unknown')],
    );

    expect(score.verdict).toEqual({ expected: 'check_first', got: 'check_first' });
  });
});

describe('criterionAnswerCheck', () => {
  const extraction = fixture.extraction;
  const answer = (value: unknown): GenerateResult => ({
    content: JSON.stringify(value),
    finishReason: 'stop',
    usage: { promptTokens: null, outputTokens: null, totalDurationMs: null },
  });

  it('accepts an answer whose quote is found in a cited item', () => {
    expect(
      criterionAnswerCheck(answer({ status: 'met', sources: ['workMode'], quote: 'remote', reason: 'Remote' }), extraction),
    ).toEqual({ said: 'met', problem: null, unknownSources: [], quoteShapes: [] });
  });

  it('accepts an answer whose quote is found though it also cites an item that does not exist', () => {
    expect(
      criterionAnswerCheck(answer({ status: 'met', sources: ['work_type'], quote: 'remote', reason: 'Remote' }), extraction),
    ).toEqual({ said: 'met', problem: null, unknownSources: ['other'], quoteShapes: [] });
  });

  it('names a cited item that does not exist beside a quote the job does not hold', () => {
    expect(
      criterionAnswerCheck(
        answer({ status: 'met', sources: ['work_type'], quote: 'Fully remote', reason: 'Remote' }),
        extraction,
      ),
    ).toEqual({ said: 'met', problem: 'quote_not_found', unknownSources: ['other'], quoteShapes: ['new_words'] });
  });

  it('names a quote that the cited items do not contain', () => {
    expect(criterionAnswerCheck(answer({ status: 'not_met', sources: ['r2'], quote: 'Go', reason: 'No' }), extraction)).toEqual({
      said: 'not_met',
      problem: 'quote_not_found',
      unknownSources: [],
      quoteShapes: ['new_words'],
    });
  });

  it('has nothing to check for an unclear answer', () => {
    expect(criterionAnswerCheck(answer({ status: 'unclear', sources: [], quote: '', reason: 'Not stated' }), extraction)).toEqual(
      { said: 'unclear', problem: null, unknownSources: [], quoteShapes: [] },
    );
  });
});

describe('criterionAnswerCheck unknown sources', () => {
  const answer = (sources: string[]): GenerateResult => ({
    content: JSON.stringify({ status: 'met', sources, quote: 'remote', reason: 'Remote' }),
    finishReason: 'stop',
    usage: { promptTokens: null, outputTokens: null, totalDurationMs: null },
  });

  // Kinds only: the cited text itself is model output and stays out of the report. Names the
  // analyzer reads as a job item, and candidate facts, are not unknown.
  it.each([
    [['f1', 'facts.workMode', 'work_mode'], []],
    [['facts.salaryRange'], ['path']],
    [
      ['workMode', 'remote', 'job.facts.pay'],
      ['other', 'path'],
    ],
    // The fixture states no eligibility condition and no location.
    [['e1', 'R9', 'location'], ['missing_item']],
    [['b1'], ['block']],
    [['hiring_location'], ['eligibility_kind']],
    [['Remote work'], ['text']],
  ])('tells the kind of the unknown sources in %j', (sources, kinds) => {
    expect(criterionAnswerCheck(answer(sources), fixture.extraction).unknownSources).toEqual(kinds);
  });
});

describe('criterionAnswerCheck quote shapes', () => {
  const answer = (quote: string): GenerateResult => ({
    content: JSON.stringify({ status: 'met', sources: ['workMode'], quote, reason: 'Remote' }),
    finishReason: 'stop',
    usage: { promptTokens: null, outputTokens: null, totalDurationMs: null },
  });

  // Shapes only: the quote is model output and stays out of the report. The job items read
  // "Backend Engineer", "remote", "5+ years of TypeScript", "Kafka" and "Clear writing".
  it.each([
    ['', ['empty']],
    ['"Remote"', ['found_ignoring_punctuation', 'quote_marks']],
    ['Backend Engineer…', ['ellipsis', 'found_ignoring_punctuation']],
    ['TypeScript, Kafka', ['words_in_job']],
    ['Fully remote', ['new_words']],
  ])('tells the shape of the rejected quote %j', (quote, shapes) => {
    expect(criterionAnswerCheck(answer(quote), fixture.extraction).quoteShapes).toEqual(shapes);
  });
});
