import { describe, expect, it, vi } from 'vitest';
import { joinContinued, SchemaInvalidError, type GenerateResult } from '@sabiobra/contracts';
import {
  buildEligibilityRequest,
  checkEligibility,
  ELIGIBILITY_PROMPT_VERSION,
  eligibilityKey,
  eligibilityRefs,
  parseEligibility,
} from './eligibility';
import type { JobExtraction } from './extraction';
import { aboutMeFacts } from './match';

const extraction: JobExtraction = {
  title: { text: 'Full-Stack Engineer', sourceBlockIds: ['b1'] },
  company: null,
  workMode: { modes: ['remote'], sourceBlockIds: ['b2'] },
  location: { text: 'Remote (United States or Canada)', sourceBlockIds: ['b2'] },
  employmentType: null,
  schedule: null,
  salary: null,
  eligibility: [
    { kind: 'hiring_location', text: 'We hire only in the United States and Canada.', sourceBlockIds: ['b18'] },
    { kind: 'visa_sponsorship', text: 'We do not sponsor visas.', sourceBlockIds: ['b19'] },
  ],
  requirements: [{ text: 'TypeScript', importance: 'required', category: 'skill', sourceBlockIds: ['b3'] }],
};

const facts = aboutMeFacts('Location: Montevideo, Uruguay.\nWork authorization: Uruguay only.\nTypeScript, 4 years.');

const answer = {
  checks: [
    { id: 'e1', status: 'fails', factIds: ['f1'] },
    { id: 'e2', status: 'meets', factIds: ['f1', 'f2'] },
  ],
};

function result(content: unknown, finishReason: string | null = 'stop'): GenerateResult {
  return {
    content: typeof content === 'string' ? content : JSON.stringify(content),
    finishReason,
    usage: { promptTokens: null, outputTokens: null, totalDurationMs: null },
  };
}

describe('eligibilityRefs', () => {
  it('numbers the eligibility conditions, leaving out the location when a hiring location is stated', () => {
    expect(eligibilityRefs(extraction)).toEqual([
      { id: 'e1', kind: 'hiring_location', text: 'We hire only in the United States and Canada.' },
      { id: 'e2', kind: 'visa_sponsorship', text: 'We do not sponsor visas.' },
    ]);
  });

  it('checks the stated location when no condition says where the job hires', () => {
    const job = { ...extraction, eligibility: extraction.eligibility.slice(1) };

    expect(eligibilityRefs(job)).toEqual([
      { id: 'e1', kind: 'visa_sponsorship', text: 'We do not sponsor visas.' },
      { id: 'location', kind: 'location', text: 'Remote (United States or Canada)' },
    ]);
  });

  it('is empty when the job states neither conditions nor a location', () => {
    expect(eligibilityRefs({ ...extraction, eligibility: [], location: null })).toEqual([]);
  });
});

describe('buildEligibilityRequest', () => {
  it('sends the facts and the conditions as data, facts first so they stay cached across jobs', () => {
    const request = buildEligibilityRequest(extraction, facts, 'qwen3:8b');
    const user = joinContinued(request.messages)[1]?.content ?? '';

    const data = user.match(/<eligibility_input>\n(.*)\n<\/eligibility_input>$/s)?.[1];
    expect(JSON.parse(data ?? '')).toEqual({ candidateFacts: facts, conditions: eligibilityRefs(extraction) });
    expect(user.indexOf(JSON.stringify(request.responseSchema))).toBeLessThan(user.indexOf('<eligibility_input>'));
    expect(request.messages.filter((message) => message.cacheBreakpoint)).toHaveLength(2);
  });

  it('adds the skill instruction', () => {
    const request = buildEligibilityRequest(extraction, facts, 'qwen3:8b', { skillInstruction: 'LATAM includes Uruguay.' });

    expect(joinContinued(request.messages)[1]?.content).toContain('LATAM includes Uruguay.');
  });

  // A failing snapshot means the default prompt changed: bump ELIGIBILITY_PROMPT_VERSION (PROJECT.md §14.4).
  it('keeps the default prompt text stable for its version', () => {
    const { messages } = buildEligibilityRequest(extraction, facts, 'qwen3:8b');

    expect({ version: ELIGIBILITY_PROMPT_VERSION, messages: joinContinued(messages) }).toMatchSnapshot();
  });
});

describe('eligibilityKey', () => {
  const key = eligibilityKey(extraction, facts, 'qwen3:8b', { skillInstruction: 'x' });

  it.each([
    ['conditions', () => eligibilityKey({ ...extraction, eligibility: [] }, facts, 'qwen3:8b', { skillInstruction: 'x' })],
    ['facts', () => eligibilityKey(extraction, facts.slice(1), 'qwen3:8b', { skillInstruction: 'x' })],
    ['model', () => eligibilityKey(extraction, facts, 'qwen3:4b', { skillInstruction: 'x' })],
    ['skill instruction', () => eligibilityKey(extraction, facts, 'qwen3:8b')],
  ])('changes with the %s', (_case, other) => {
    expect(other()).not.toBe(key);
  });

  it('includes the prompt version', () => {
    expect(key).toContain(ELIGIBILITY_PROMPT_VERSION);
  });
});

describe('parseEligibility', () => {
  it('returns one check per condition, in condition order', () => {
    const shuffled = { checks: [answer.checks[1], answer.checks[0]] };

    expect(parseEligibility(result(shuffled), extraction, facts)).toEqual(answer.checks);
  });

  it('treats meets or fails without cited facts as unknown: a claim about the job seeker needs a fact', () => {
    const uncited = { checks: [{ id: 'e1', status: 'fails', factIds: [] }, answer.checks[1]] };

    expect(parseEligibility(result(uncited), extraction, facts)[0]).toEqual({ id: 'e1', status: 'unknown', factIds: [] });
  });

  // "Brazil (Remote)" says where the job is listed, not who may be hired: only an explicit condition rules one out.
  it('never fails the job seeker on the stated location alone, only on an eligibility condition', () => {
    const job = { ...extraction, eligibility: extraction.eligibility.slice(1) };
    const checks = {
      checks: [
        { id: 'e1', status: 'fails', factIds: ['f2'] },
        { id: 'location', status: 'fails', factIds: ['f1'] },
      ],
    };

    expect(parseEligibility(result(checks), job, facts)).toEqual([
      { id: 'e1', status: 'fails', factIds: ['f2'] },
      { id: 'location', status: 'unknown', factIds: [] },
    ]);
  });

  it('keeps a stated location that the job seeker meets', () => {
    const job = { ...extraction, eligibility: [] };
    const checks = { checks: [{ id: 'location', status: 'meets', factIds: ['f1'] }] };

    expect(parseEligibility(result(checks), job, facts)).toEqual([{ id: 'location', status: 'meets', factIds: ['f1'] }]);
  });

  it('drops facts cited for an unknown status', () => {
    const cited = { checks: [{ id: 'e1', status: 'unknown', factIds: ['f1'] }, answer.checks[1]] };

    expect(parseEligibility(result(cited), extraction, facts)[0]).toEqual({ id: 'e1', status: 'unknown', factIds: [] });
  });

  const [first, second] = answer.checks;
  it.each([
    ['text that is not JSON', result('{"checks": [')],
    ['an unknown status', result({ checks: [{ ...first, status: 'maybe' }, second] })],
    ['a missing condition', result({ checks: [first] })],
    ['a repeated condition', result({ checks: [first, first, second] })],
    ['an unknown condition', result({ checks: [first, second, { id: 'e9', status: 'unknown', factIds: [] }] })],
    ['an unknown fact', result({ checks: [{ ...first, factIds: ['f9'] }, second] })],
  ])('rejects %s with SCHEMA_INVALID', (_case, invalid) => {
    expect(() => parseEligibility(invalid, extraction, facts)).toThrow(SchemaInvalidError);
  });
});

describe('checkEligibility', () => {
  it('asks the model once and returns the checked result', async () => {
    const generate = vi.fn().mockResolvedValue(result(answer));
    const signal = new AbortController().signal;

    await expect(checkEligibility(generate, extraction, facts, 'qwen3:8b', signal)).resolves.toEqual(answer.checks);
    expect(generate).toHaveBeenCalledWith(buildEligibilityRequest(extraction, facts, 'qwen3:8b'), signal);
  });

  it.each([
    ['nothing to check', { ...extraction, eligibility: [], location: null }, facts],
    ['no facts', extraction, []],
  ])('asks nothing of the model with %s', async (_case, job, candidateFacts) => {
    const generate = vi.fn();

    await expect(checkEligibility(generate, job, candidateFacts, 'qwen3:8b', new AbortController().signal)).resolves.toEqual([]);
    expect(generate).not.toHaveBeenCalled();
  });
});
