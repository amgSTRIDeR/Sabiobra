import { joinContinued } from '@sabiobra/contracts';
import { describe, expect, it, vi } from 'vitest';
import { OutputTruncatedError, SchemaInvalidError, type GenerateResult, type UserContext } from '@sabiobra/contracts';
import {
  buildCriterionRequest,
  checkCriteria,
  CRITERIA_PROMPT_VERSION,
  criteriaKey,
  jobRefs,
  parseCriterion,
  sourceBlockIdsOf,
} from './criteria';
import type { JobExtraction } from './extraction';
import { aboutMeFacts } from './match';

const extraction: JobExtraction = {
  title: { text: 'Backend Engineer', sourceBlockIds: ['b1'] },
  company: null,
  workMode: { modes: ['remote'], sourceBlockIds: ['b2'] },
  location: { text: 'Remote (US only)', sourceBlockIds: ['b2'] },
  employmentType: null,
  schedule: null,
  salary: { text: '$120k', sourceBlockIds: ['b6'] },
  eligibility: [{ kind: 'hiring_location', text: 'We hire only in the US', sourceBlockIds: ['b2', 'b5'] }],
  requirements: [{ text: 'Fluent English', importance: 'required', category: 'language', sourceBlockIds: ['b3'] }],
};

const criteria: UserContext['criteria'] = [
  { text: 'Remote work must be permitted from Peru', importance: 'dealbreaker' },
  { text: 'No US citizenship required', importance: 'dealbreaker' },
];

const facts = aboutMeFacts('Location: Lima, Peru.\nLanguages: English C1, Spanish A2.');

const notMet = { status: 'not_met', sources: ['e1'], quote: 'hire only in the US', reason: 'US only.' };

function result(content: unknown, finishReason: string | null = 'stop'): GenerateResult {
  return {
    content: typeof content === 'string' ? content : JSON.stringify(content),
    finishReason,
    usage: { promptTokens: null, outputTokens: null, totalDurationMs: null },
  };
}

const parse = (answer: unknown, id = 'c1') => parseCriterion(result(answer), extraction, id);

describe('jobRefs', () => {
  it('lists the stated facts by name and numbers the eligibility conditions and requirements', () => {
    expect(jobRefs(extraction)).toEqual({
      facts: { title: 'Backend Engineer', workMode: 'remote', location: 'Remote (US only)', salary: '$120k' },
      eligibility: [{ id: 'e1', kind: 'hiring_location', text: 'We hire only in the US' }],
      requirements: [{ id: 'r1', text: 'Fluent English', importance: 'required', category: 'language' }],
    });
  });
});

describe('sourceBlockIdsOf', () => {
  it('maps cited job items to the page blocks that state them, without repeats', () => {
    expect(sourceBlockIdsOf(extraction, ['e1', 'location', 'r1'])).toEqual(['b2', 'b5', 'b3']);
  });

  it('maps the whole eligibility list to the blocks of all its conditions', () => {
    expect(sourceBlockIdsOf(extraction, ['eligibility'])).toEqual(['b2', 'b5']);
  });
});

describe('buildCriterionRequest', () => {
  const request = buildCriterionRequest(extraction, criteria[1]!, facts, 'qwen3:8b', { skillInstruction: 'Answer in Russian.' });
  const user = joinContinued(request.messages)[1]?.content ?? '';

  it('sends the job, the facts and one criterion as data, with the schema before them', () => {
    const data = JSON.parse(user.match(/<criteria_input>\n(.*)\n<\/criteria_input>$/s)?.[1] ?? '');
    expect(data).toEqual({
      job: jobRefs(extraction),
      candidateFacts: facts,
      criterion: { text: 'No US citizenship required', importance: 'dealbreaker' },
    });
    expect(user.indexOf(JSON.stringify(request.responseSchema))).toBeLessThan(user.indexOf('<criteria_input>'));
    expect(user).toContain('Answer in Russian.');
  });

  // The prompt cache reuses the prefix, so only the criterion differs between requests.
  it('puts the criterion last, after everything that is the same for every criterion', () => {
    const other = buildCriterionRequest(extraction, criteria[0]!, facts, 'qwen3:8b', { skillInstruction: 'Answer in Russian.' });
    const otherUser = joinContinued(other.messages)[1]?.content ?? '';

    expect(other.messages[0]).toEqual(request.messages[0]);
    expect(user.slice(0, user.indexOf('"criterion"'))).toBe(otherUser.slice(0, otherUser.indexOf('"criterion"')));
  });

  // A failing snapshot means the default prompt changed: bump CRITERIA_PROMPT_VERSION (PROJECT.md §14.4).
  it('keeps the default prompt text stable for its version', () => {
    const { messages } = buildCriterionRequest(extraction, criteria[0]!, facts, 'qwen3:8b');

    expect({ version: CRITERIA_PROMPT_VERSION, messages: joinContinued(messages) }).toMatchSnapshot();
  });
});

describe('criteriaKey', () => {
  const key = criteriaKey(extraction, criteria, facts, 'qwen3:8b');

  it.each([
    ['job', () => criteriaKey({ ...extraction, salary: null }, criteria, facts, 'qwen3:8b')],
    ['criteria', () => criteriaKey(extraction, criteria.slice(1), facts, 'qwen3:8b')],
    [
      'importance',
      () => criteriaKey(extraction, [{ ...criteria[0]!, importance: 'important' }, criteria[1]!], facts, 'qwen3:8b'),
    ],
    ['facts', () => criteriaKey(extraction, criteria, [], 'qwen3:8b')],
    ['model', () => criteriaKey(extraction, criteria, facts, 'qwen3:4b')],
    ['skill instruction', () => criteriaKey(extraction, criteria, facts, 'qwen3:8b', { skillInstruction: 'Be strict.' })],
  ])('changes with the %s', (_case, other) => {
    expect(other()).not.toBe(key);
  });

  it('includes the prompt version', () => {
    expect(key).toContain(CRITERIA_PROMPT_VERSION);
  });
});

describe('parseCriterion', () => {
  it('keeps a result whose quote is in a cited job item, ignoring case and spacing', () => {
    expect(parse({ ...notMet, quote: 'Hire  ONLY in the us' }, 'c2')).toEqual({
      id: 'c2',
      ...notMet,
      quote: 'Hire  ONLY in the us',
    });
  });

  // The model may cite a real item but describe it wrongly; only the job's own words count.
  it('makes a result unclear when its quote is in no job item', () => {
    expect(parse({ ...notMet, quote: 'export control rules apply' })).toMatchObject({ status: 'unclear' });
  });

  it('makes a met or not met result without a quote unclear', () => {
    expect(parse({ ...notMet, status: 'met', quote: '' })).toMatchObject({ status: 'unclear' });
  });

  // A criterion that rules a condition out is met when the job states no such condition.
  it('accepts met without a quote when it cites only the whole eligibility list', () => {
    expect(parse({ status: 'met', sources: ['eligibility'], quote: '', reason: 'Not mentioned.' })).toMatchObject({
      status: 'met',
      sources: ['eligibility'],
    });
  });

  it('makes met without a quote unclear when it also cites an item that does not exist', () => {
    expect(parse({ status: 'met', sources: ['eligibility', 'e7'], quote: '', reason: 'Not mentioned.' })).toMatchObject({
      status: 'unclear',
      sources: ['eligibility'],
    });
  });

  // PROJECT.md §10.1: a citation that does not exist is dropped; the quote found in a job item decides.
  it('drops a cited job item that does not exist and keeps a result its quote supports', () => {
    expect(parse({ ...notMet, sources: ['e1', 'e7'] })).toMatchObject({ status: 'not_met', sources: ['e1'] });
    expect(parse({ ...notMet, sources: ['schedule'] })).toMatchObject({ status: 'not_met', sources: ['e1'] });
  });

  it('makes a result citing a job item that does not exist unclear when no job item holds its quote', () => {
    expect(parse({ ...notMet, sources: ['e1', 'e7'], quote: 'export control rules apply' })).toMatchObject({
      status: 'unclear',
      sources: ['e1'],
    });
  });

  it('keeps an unclear result as it is', () => {
    const unclear = { status: 'unclear', sources: [], quote: '', reason: 'Not stated.' };

    expect(parse(unclear)).toEqual({ id: 'c1', ...unclear });
  });

  it.each([
    ['text that is not JSON', result('nope')],
    ['an unknown status', result({ ...notMet, status: 'maybe' })],
    ['a missing field', result({ status: 'met', sources: [], reason: '' })],
  ])('rejects %s with SCHEMA_INVALID', (_case, invalid) => {
    expect(() => parseCriterion(invalid, extraction, 'c1')).toThrow(SchemaInvalidError);
  });

  it('reports a cut-off answer as OUTPUT_TRUNCATED, not as an invalid one', () => {
    expect(() => parseCriterion(result(notMet, 'length'), extraction, 'c1')).toThrow(OutputTruncatedError);
  });
});

describe('checkCriteria', () => {
  const metByAbsence = { status: 'met', sources: ['eligibility'], quote: '', reason: 'Not mentioned.' };

  it('asks about one criterion at a time, in order, and reports each', async () => {
    const generate = vi.fn().mockResolvedValueOnce(result(metByAbsence)).mockResolvedValueOnce(result(notMet));
    const signal = new AbortController().signal;
    const onCriterion = vi.fn();

    const results = await checkCriteria(generate, extraction, criteria, facts, 'qwen3:8b', signal, {}, onCriterion);

    expect(results.map((item) => [item.id, item.status])).toEqual([
      ['c1', 'met'],
      ['c2', 'not_met'],
    ]);
    expect(generate).toHaveBeenNthCalledWith(1, buildCriterionRequest(extraction, criteria[0]!, facts, 'qwen3:8b'), signal);
    expect(generate).toHaveBeenNthCalledWith(2, buildCriterionRequest(extraction, criteria[1]!, facts, 'qwen3:8b'), signal);
    expect(onCriterion.mock.calls).toEqual([
      [1, 2, 'c1'],
      [2, 2, 'c2'],
    ]);
  });

  const mixed: UserContext['criteria'] = [
    { text: 'Salary of at least USD 60,000 per year', importance: 'important' },
    { text: 'Remote work must be permitted from Peru', importance: 'dealbreaker' },
    { text: 'No US citizenship required', importance: 'dealbreaker' },
  ];

  it('checks dealbreakers first and returns the results in the order of the criteria', async () => {
    const generate = vi.fn().mockResolvedValue(result(metByAbsence));
    const signal = new AbortController().signal;

    const results = await checkCriteria(generate, extraction, mixed, facts, 'qwen3:8b', signal);

    expect(generate.mock.calls.map(([request]) => request)).toEqual(
      [mixed[1]!, mixed[2]!, mixed[0]!].map((criterion) => buildCriterionRequest(extraction, criterion, facts, 'qwen3:8b')),
    );
    expect(results.map((item) => item.id)).toEqual(['c1', 'c2', 'c3']);
  });

  it('stops at the first dealbreaker that is not met and leaves the rest not checked', async () => {
    const generate = vi.fn().mockResolvedValue(result(notMet));
    const onCriterion = vi.fn();

    const results = await checkCriteria(
      generate,
      extraction,
      mixed,
      facts,
      'qwen3:8b',
      new AbortController().signal,
      {},
      onCriterion,
    );

    expect(generate).toHaveBeenCalledTimes(1);
    expect(onCriterion.mock.calls).toEqual([[1, 3, 'c2']]);
    expect(results).toEqual([
      { id: 'c1', status: 'not_checked', sources: [], quote: '', reason: '' },
      { id: 'c2', status: 'not_met', sources: ['e1'], quote: 'hire only in the US', reason: 'US only.' },
      { id: 'c3', status: 'not_checked', sources: [], quote: '', reason: '' },
    ]);
  });

  it('checks every criterion when asked to, as an eval needs', async () => {
    const generate = vi.fn().mockResolvedValue(result(notMet));
    const onCriterion = vi.fn();

    const results = await checkCriteria(
      generate,
      extraction,
      mixed,
      facts,
      'qwen3:8b',
      new AbortController().signal,
      { checkAll: true },
      onCriterion,
    );

    expect(results.map((item) => item.status)).toEqual(['not_met', 'not_met', 'not_met']);
    expect(onCriterion.mock.calls).toEqual([
      [1, 3, 'c2'],
      [2, 3, 'c3'],
      [3, 3, 'c1'],
    ]);
  });

  describe('a criterion checked by a rule', () => {
    const noCitizenship = {
      text: 'No citizenship, permanent residency or green card requirement',
      importance: 'dealbreaker' as const,
      rule: { noConditions: ['citizenship' as const, 'residency' as const] },
    };
    const check = (job: JobExtraction, generate = vi.fn()) =>
      checkCriteria(generate, job, [noCitizenship], facts, 'qwen3:8b', new AbortController().signal);

    it('is not met without asking the model when the job states such a condition, quoting it', async () => {
      const generate = vi.fn();
      const job: JobExtraction = {
        ...extraction,
        eligibility: [
          ...extraction.eligibility,
          { kind: 'citizenship', text: 'You must be a US citizen.', sourceBlockIds: ['b7'] },
        ],
      };

      await expect(check(job, generate)).resolves.toEqual([
        {
          id: 'c1',
          status: 'not_met',
          sources: ['e2'],
          quote: 'You must be a US citizen.',
          reason: 'The job states this condition.',
        },
      ]);
      expect(generate).not.toHaveBeenCalled();
    });

    it('is met without asking the model when neither the conditions nor the requirements mention it', async () => {
      const generate = vi.fn();

      await expect(check(extraction, generate)).resolves.toEqual([
        { id: 'c1', status: 'met', sources: ['eligibility'], quote: '', reason: 'The job states no such condition.' },
      ]);
      expect(generate).not.toHaveBeenCalled();
    });

    it('asks the model when a requirement mentions such a condition, as extraction may have put it there', async () => {
      const generate = vi.fn().mockResolvedValue(result(notMet));
      const job: JobExtraction = {
        ...extraction,
        requirements: [
          ...extraction.requirements,
          { text: 'Green Card holder', importance: 'required', category: 'other', sourceBlockIds: ['b8'] },
        ],
      };

      const [answer] = await check(job, generate);

      expect(generate).toHaveBeenCalledTimes(1);
      expect(answer).toMatchObject({ status: 'not_met', quote: 'hire only in the US' });
    });

    it('asks the model when a condition of another kind mentions it, as extraction may have mislabelled it', async () => {
      const generate = vi.fn().mockResolvedValue(result(notMet));
      const job: JobExtraction = {
        ...extraction,
        eligibility: [
          { kind: 'hiring_location', text: 'We hire only in the US', sourceBlockIds: ['b2'] },
          { kind: 'other', text: 'US citizens only', sourceBlockIds: ['b9'] },
        ],
      };

      await check(job, generate);

      expect(generate).toHaveBeenCalledTimes(1);
    });

    it('stops the check like any other dealbreaker that is not met', async () => {
      const generate = vi.fn();
      const job: JobExtraction = {
        ...extraction,
        eligibility: [{ kind: 'residency', text: 'Permanent residents only', sourceBlockIds: ['b2'] }],
      };

      const results = await checkCriteria(
        generate,
        job,
        [noCitizenship, ...criteria],
        facts,
        'qwen3:8b',
        new AbortController().signal,
      );

      expect(results.map((item) => item.status)).toEqual(['not_met', 'not_checked', 'not_checked']);
      expect(generate).not.toHaveBeenCalled();
    });
  });

  it.each([
    ['citizenship', 'U.S. citizenship required'],
    ['security_clearance', 'Active TS/SCI clearance'],
    ['export_control', 'Must qualify as a US person under ITAR'],
    ['relocation', 'Willing to relocate to Austin'],
  ] as const)('finds a requirement that mentions %s', async (condition, text) => {
    const generate = vi.fn().mockResolvedValue(result(notMet));
    const job: JobExtraction = {
      ...extraction,
      requirements: [{ text, importance: 'required', category: 'other', sourceBlockIds: ['b3'] }],
    };
    const criterion = { text: 'rule', importance: 'dealbreaker' as const, rule: { noConditions: [condition] } };

    await checkCriteria(generate, job, [criterion], facts, 'qwen3:8b', new AbortController().signal);

    expect(generate).toHaveBeenCalledTimes(1);
  });

  it('asks nothing of the model without criteria', async () => {
    const generate = vi.fn();

    await expect(checkCriteria(generate, extraction, [], facts, 'qwen3:8b', new AbortController().signal)).resolves.toEqual([]);
    expect(generate).not.toHaveBeenCalled();
  });
});

describe('buildCriterionRequest caching', () => {
  const stableParts = (job: JobExtraction, criterion: (typeof criteria)[number]) =>
    buildCriterionRequest(job, criterion, facts, 'qwen3:8b')
      .messages.filter((message) => message.cacheBreakpoint)
      .map((message) => message.content);

  it('keeps everything but the criterion cached across the criteria of one job', () => {
    const parts = stableParts(extraction, criteria[0]!);

    expect(parts).toHaveLength(3);
    expect(stableParts(extraction, criteria[1]!)).toEqual(parts);
    expect(parts.join('')).not.toContain(criteria[0]!.text);
  });

  it('keeps the About me part cached across jobs', () => {
    const other: JobExtraction = { ...extraction, title: { text: 'Other role', sourceBlockIds: ['b1'] } };

    expect(stableParts(other, criteria[0]!).slice(0, 2)).toEqual(stableParts(extraction, criteria[0]!).slice(0, 2));
    expect(stableParts(other, criteria[0]!)[2]).not.toEqual(stableParts(extraction, criteria[0]!)[2]);
  });
});

describe('parseCriterion source names', () => {
  // The same job item written another way: the quote is still checked against it.
  it.each([['facts.location'], ['job.facts.location'], ['Location'], ['eligibility.e1'], ['E1']])(
    'reads %s as the job item it names',
    (source) => {
      const expected = source.toLowerCase().endsWith('e1') ? 'e1' : 'location';
      expect(parse({ status: 'met', sources: [source], quote: 'US', reason: 'US.' })).toMatchObject({
        status: 'met',
        sources: [expected],
      });
    },
  );

  it('reads a snake_case name as the fact it names', () => {
    expect(parse({ status: 'met', sources: ['work_mode'], quote: 'remote', reason: 'Remote.' })).toMatchObject({
      status: 'met',
      sources: ['workMode'],
    });
  });

  // The prompt asks the model to use the candidate facts; they are not job items, so they never decide.
  it('leaves out cited candidate facts without making the result unclear', () => {
    expect(parse({ ...notMet, sources: ['f1', 'e1'] })).toMatchObject({ status: 'not_met', sources: ['e1'] });
  });

  it('still makes a result that cites only candidate facts unclear when its quote is in no job item', () => {
    expect(parse({ ...notMet, sources: ['f1'], quote: 'export control rules apply' })).toMatchObject({
      status: 'unclear',
      sources: [],
    });
  });
});

describe('parseCriterion quote in an uncited job item', () => {
  // The work mode reads "remote", so the model quotes the location's words while citing the work mode.
  it('adds the item that holds the quote to the sources', () => {
    expect(parse({ status: 'met', sources: ['workMode'], quote: 'Remote (US only)', reason: 'Remote.' })).toMatchObject({
      status: 'met',
      sources: ['workMode', 'location'],
    });
  });

  it('finds the item for a quote when only candidate facts are cited', () => {
    expect(parse({ ...notMet, sources: ['f1'] })).toMatchObject({ status: 'not_met', sources: ['e1'] });
  });

  it('keeps the sources as cited when a cited item holds the quote', () => {
    expect(parse({ status: 'met', sources: ['workMode'], quote: 'remote', reason: 'Remote.' })).toMatchObject({
      status: 'met',
      sources: ['workMode'],
    });
  });

  it('finds the item for a quote when the only cited ID does not exist', () => {
    expect(parse({ ...notMet, sources: ['e7'] })).toMatchObject({ status: 'not_met', sources: ['e1'] });
  });
});
