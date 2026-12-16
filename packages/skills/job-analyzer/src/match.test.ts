import { joinContinued } from '@sabiobra/contracts';
import { describe, expect, it, vi } from 'vitest';
import { OutputTruncatedError, SchemaInvalidError, type GenerateResult } from '@sabiobra/contracts';
import type { JobExtraction } from './extraction';
import {
  aboutMeFacts,
  buildMatchRequest,
  MATCH_PROMPT_VERSION,
  matchKey,
  matchRequirements,
  parseMatch,
  requirementRefs,
} from './match';

const extraction: JobExtraction = {
  title: { text: 'Backend Engineer', sourceBlockIds: ['b1'] },
  company: null,
  workMode: null,
  location: null,
  employmentType: null,
  schedule: null,
  salary: null,
  eligibility: [],
  requirements: [
    { text: '5+ years of TypeScript', importance: 'required', category: 'experience', sourceBlockIds: ['b2'] },
    { text: 'Kubernetes', importance: 'preferred', category: 'skill', sourceBlockIds: ['b3'] },
    { text: 'Clear communication', importance: 'required', category: 'other', sourceBlockIds: ['b4'] },
  ],
};

const aboutMe =
  'Location: Montevideo, Uruguay.\n\n  Programming: TypeScript, Python.  \nExperience: ~4 years in web development.\n';
const facts = aboutMeFacts(aboutMe);

const answer = {
  matches: [
    { id: 'r1', status: 'partial', factIds: ['f2', 'f3'] },
    { id: 'r2', status: 'not_evidenced', factIds: [] },
    { id: 'r3', status: 'unknown', factIds: [] },
  ],
};

function result(content: unknown, finishReason: string | null = 'stop'): GenerateResult {
  return {
    content: typeof content === 'string' ? content : JSON.stringify(content),
    finishReason,
    usage: { promptTokens: null, outputTokens: null, totalDurationMs: null },
  };
}

describe('aboutMeFacts', () => {
  it('turns each non-empty line into a numbered fact', () => {
    expect(facts).toEqual([
      { id: 'f1', text: 'Location: Montevideo, Uruguay.' },
      { id: 'f2', text: 'Programming: TypeScript, Python.' },
      { id: 'f3', text: 'Experience: ~4 years in web development.' },
    ]);
  });
});

describe('requirementRefs', () => {
  it('numbers the requirements in extraction order, without their sources', () => {
    expect(requirementRefs(extraction)[1]).toEqual({
      id: 'r2',
      text: 'Kubernetes',
      importance: 'preferred',
      category: 'skill',
    });
  });
});

describe('buildMatchRequest', () => {
  it('sends the requirements and the facts as data, with the schema before them', () => {
    const request = buildMatchRequest(extraction, facts, 'qwen3:8b');
    const user = joinContinued(request.messages)[1]?.content ?? '';

    expect(request).toMatchObject({ model: 'qwen3:8b', temperature: 0 });
    const data = user.match(/<match_input>\n(.*)\n<\/match_input>$/s)?.[1];
    expect(JSON.parse(data ?? '')).toEqual({ requirements: requirementRefs(extraction), candidateFacts: facts });
    expect(user.indexOf(JSON.stringify(request.responseSchema))).toBeLessThan(user.indexOf('<match_input>'));
  });

  it('adds the skill instruction', () => {
    const request = buildMatchRequest(extraction, facts, 'qwen3:8b', { skillInstruction: 'Skip soft skills.' });

    expect(joinContinued(request.messages)[1]?.content).toContain('Skip soft skills.');
  });

  // A failing snapshot means the default prompt changed: bump MATCH_PROMPT_VERSION (PROJECT.md §14.4).
  it('keeps the default prompt text stable for its version', () => {
    const { messages } = buildMatchRequest(extraction, facts, 'qwen3:8b');

    expect({ version: MATCH_PROMPT_VERSION, messages: joinContinued(messages) }).toMatchSnapshot();
  });
});

describe('matchKey', () => {
  const key = matchKey(extraction, facts, 'qwen3:8b', { skillInstruction: 'Skip soft skills.' });

  it('ignores spacing around the skill instruction', () => {
    expect(matchKey(extraction, facts, 'qwen3:8b', { skillInstruction: ' Skip soft skills.\n' })).toBe(key);
  });

  it.each([
    [
      'requirements',
      () => matchKey({ ...extraction, requirements: [] }, facts, 'qwen3:8b', { skillInstruction: 'Skip soft skills.' }),
    ],
    ['facts', () => matchKey(extraction, facts.slice(1), 'qwen3:8b', { skillInstruction: 'Skip soft skills.' })],
    ['model', () => matchKey(extraction, facts, 'qwen3:4b', { skillInstruction: 'Skip soft skills.' })],
    ['skill instruction', () => matchKey(extraction, facts, 'qwen3:8b')],
  ])('changes with the %s', (_case, other) => {
    expect(other()).not.toBe(key);
  });

  it('includes the prompt version', () => {
    expect(key).toContain(MATCH_PROMPT_VERSION);
  });
});

describe('parseMatch', () => {
  it('returns one match per requirement, in requirement order', () => {
    const shuffled = { matches: [answer.matches[2], answer.matches[0], answer.matches[1]] };

    expect(parseMatch(result(shuffled), extraction, facts)).toEqual(answer.matches);
  });

  it('treats a match or partial match without cited facts as not evidenced', () => {
    const uncited = { matches: [{ id: 'r1', status: 'matched', factIds: [] }, answer.matches[1], answer.matches[2]] };

    expect(parseMatch(result(uncited), extraction, facts)[0]).toEqual({ id: 'r1', status: 'not_evidenced', factIds: [] });
  });

  const [first, second] = answer.matches;

  it.each([
    ['text that is not JSON', result('{"matches": [')],
    ['an unknown status', result({ matches: [{ ...first, status: 'yes' }, second, answer.matches[2]] })],
    ['a missing requirement', result({ matches: [first, second] })],
    ['a repeated requirement', result({ matches: [first, first, second, answer.matches[2]] })],
    ['an unknown requirement', result({ matches: [...answer.matches, { id: 'r9', status: 'unknown', factIds: [] }] })],
    ['an unknown fact', result({ matches: [{ ...first, factIds: ['f9'] }, second, answer.matches[2]] })],
  ])('rejects %s with SCHEMA_INVALID', (_case, invalid) => {
    expect(() => parseMatch(invalid, extraction, facts)).toThrow(SchemaInvalidError);
  });

  it('reports a cut-off answer as OUTPUT_TRUNCATED, not as an invalid one', () => {
    expect(() => parseMatch(result(answer, 'length'), extraction, facts)).toThrow(OutputTruncatedError);
  });
});

describe('matchRequirements', () => {
  it('sends the built request and returns the checked matches', async () => {
    const generate = vi.fn().mockResolvedValue(result(answer));
    const signal = new AbortController().signal;

    await expect(matchRequirements(generate, extraction, facts, 'qwen3:8b', signal)).resolves.toEqual(answer.matches);
    expect(generate).toHaveBeenCalledWith(buildMatchRequest(extraction, facts, 'qwen3:8b'), signal);
  });

  it('asks nothing of the model when there are no requirements', async () => {
    const generate = vi.fn();

    await expect(
      matchRequirements(generate, { ...extraction, requirements: [] }, facts, 'qwen3:8b', new AbortController().signal),
    ).resolves.toEqual([]);
    expect(generate).not.toHaveBeenCalled();
  });
});

describe('buildMatchRequest caching', () => {
  const stableParts = (job: JobExtraction) =>
    buildMatchRequest(job, facts, 'qwen3:8b')
      .messages.filter((message) => message.cacheBreakpoint)
      .map((message) => message.content);

  it('sends About me before the requirements, with a cache breakpoint between them', () => {
    const parts = stableParts(extraction);

    expect(parts.at(-1)).toContain(JSON.stringify(facts));
    expect(parts.join('')).not.toContain(extraction.requirements[0]?.text);
  });

  it('keeps the stable part byte-identical for another job with the same About me', () => {
    const other: JobExtraction = {
      ...extraction,
      requirements: [{ text: 'Go', importance: 'required', category: 'skill', sourceBlockIds: ['b1'] }],
    };

    expect(stableParts(other)).toEqual(stableParts(extraction));
  });
});
