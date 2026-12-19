import { type GenerateResult, joinContinued, type Message, SchemaInvalidError } from '@sabiobra/contracts';
import { describe, expect, it, vi } from 'vitest';
import {
  applyTidy,
  buildExtractRequest,
  buildTidyRequest,
  factChanges,
  parseExtract,
  parseTidy,
  tidyBackground,
} from './background-facts';

/** Synthetic data: no real person (PROJECT.md §14.4). */
const aboutMe = [
  '8 years of QA, 4 of them leading teams of 3–6',
  'Eight years in QA, four leading teams',
  'Led migration of 1,200 tests to Playwright in 2023',
  'Playwright and Cypress for UI, Postman and k6 for APIs, English C1',
].join('\n');

function result(content: unknown): GenerateResult {
  return {
    content: typeof content === 'string' ? content : JSON.stringify(content),
    finishReason: 'stop',
    usage: { promptTokens: null, outputTokens: null, totalDurationMs: null },
  };
}

function userText(messages: Message[]): string {
  return joinContinued(messages.slice(1))
    .map((message) => message.content)
    .join('');
}

describe('factChanges', () => {
  it('does not take the pronoun I for a name', () => {
    expect(
      factChanges(['Lives in Lisbon and I can work for companies abroad'], ['Lives in Lisbon; works for companies abroad']),
    ).toEqual({
      lost: [],
      added: [],
    });
  });

  it('names the numbers and names a rewrite loses or adds, and nothing for plain rewording', () => {
    expect(
      factChanges(['Led migration of 1,200 tests to Playwright in 2023'], ['Led migration of 1,000+ tests to Playwright']),
    ).toEqual({ lost: ['1200', '2023'], added: ['1000'] });
    expect(
      factChanges(
        ['I am currently living in Montevideo, Uruguay and can work as a contractor'],
        ['Lives in Montevideo, Uruguay; works as a contractor'],
      ),
    ).toEqual({ lost: [], added: [] });
  });

  it('counts a number written as a word as that number', () => {
    expect(factChanges(['8 years of QA, 4 of them leading'], ['Eight years of QA, four leading'])).toEqual({
      lost: [],
      added: [],
    });
  });
});

describe('buildTidyRequest', () => {
  it('sends the facts with their IDs as data, under rules that keep every fact', () => {
    const request = buildTidyRequest(aboutMe, 'model-x');
    const text = userText(request.messages);
    expect(text).toContain('"f3"');
    expect(text).toContain('Led migration of 1,200 tests to Playwright in 2023');
    expect(request.messages[0]?.content).toContain('Never add a fact');
  });
});

describe('parseTidy', () => {
  it('returns each change with the facts before and after, flagging one that changes a fact', () => {
    const changes = parseTidy(
      result({
        changes: [
          { kind: 'merge', factIds: ['f1', 'f2'], facts: ['8 years of QA, 4 of them leading teams of 3–6'] },
          { kind: 'shorten', factIds: ['f3'], facts: ['Led migration of 1,000+ tests to Playwright'] },
          {
            kind: 'split',
            factIds: ['f4'],
            facts: ['Playwright, Cypress (UI); Postman, k6 (APIs)', 'English C1'],
          },
        ],
      }),
      aboutMe,
    );
    expect(changes).toEqual([
      {
        kind: 'merge',
        factIds: ['f1', 'f2'],
        before: ['8 years of QA, 4 of them leading teams of 3–6', 'Eight years in QA, four leading teams'],
        after: ['8 years of QA, 4 of them leading teams of 3–6'],
        lost: [],
        added: [],
      },
      {
        kind: 'shorten',
        factIds: ['f3'],
        before: ['Led migration of 1,200 tests to Playwright in 2023'],
        after: ['Led migration of 1,000+ tests to Playwright'],
        lost: ['1200', '2023'],
        added: ['1000'],
      },
      {
        kind: 'split',
        factIds: ['f4'],
        before: ['Playwright and Cypress for UI, Postman and k6 for APIs, English C1'],
        after: ['Playwright, Cypress (UI); Postman, k6 (APIs)', 'English C1'],
        lost: [],
        added: [],
      },
    ]);
  });

  it('drops a change that leaves the facts as they are', () => {
    const facts = 'English C1';
    expect(parseTidy(result({ changes: [{ kind: 'shorten', factIds: ['f1'], facts: ['English C1'] }] }), facts)).toEqual([]);
  });

  it('rejects unknown or reused facts and a change of the wrong shape, for one repair', () => {
    const bad = [
      { kind: 'shorten', factIds: ['f9'], facts: ['x'] },
      { kind: 'merge', factIds: ['f1'], facts: ['x'] },
      { kind: 'split', factIds: ['f1'], facts: ['x'] },
      { kind: 'shorten', factIds: ['f1'], facts: [''] },
    ];
    for (const change of bad) {
      expect(() => parseTidy(result({ changes: [change] }), aboutMe)).toThrow(SchemaInvalidError);
    }
    expect(() =>
      parseTidy(
        result({
          changes: [
            { kind: 'shorten', factIds: ['f1'], facts: ['8 years of QA'] },
            { kind: 'merge', factIds: ['f1', 'f2'], facts: ['8 years of QA'] },
          ],
        }),
        aboutMe,
      ),
    ).toThrow(SchemaInvalidError);
  });
});

describe('applyTidy', () => {
  it('puts the new facts where the first old one was and takes the others out, keeping the rest in order', () => {
    const changes = parseTidy(
      result({
        changes: [
          { kind: 'merge', factIds: ['f1', 'f2'], facts: ['8 years of QA, 4 leading teams of 3–6'] },
          { kind: 'split', factIds: ['f4'], facts: ['Playwright, Cypress, Postman, k6', 'English C1'] },
        ],
      }),
      aboutMe,
    );
    expect(applyTidy(aboutMe, changes)).toBe(
      [
        '8 years of QA, 4 leading teams of 3–6',
        'Led migration of 1,200 tests to Playwright in 2023',
        'Playwright, Cypress, Postman, k6',
        'English C1',
      ].join('\n'),
    );
    expect(applyTidy(aboutMe, [])).toBe(aboutMe);
  });
});

describe('tidyBackground', () => {
  it('asks once and repairs a broken answer once', async () => {
    const generate = vi
      .fn()
      .mockResolvedValueOnce(result('not json'))
      .mockResolvedValueOnce(result({ changes: [] }));
    await expect(tidyBackground(generate, aboutMe, 'model-x', new AbortController().signal)).resolves.toEqual([]);
    expect(generate).toHaveBeenCalledTimes(2);
  });
});

describe('extract', () => {
  const document = 'Alex Example\nQA Lead · Lisbon\n\nExperience\nQA Lead | Example Shop · 2019–2024\n- Led a team of 5';

  it('sends the document and the facts already there as data', () => {
    const text = userText(buildExtractRequest({ document, aboutMe: 'Lives in Lisbon' }, 'model-x').messages);
    expect(text).toContain('Led a team of 5');
    expect(text).toContain('Lives in Lisbon');
  });

  it('proposes each fact, naming the numbers and names the document does not hold', () => {
    expect(
      parseExtract(result({ facts: ['QA Lead at Example Shop, 2019–2024', ' Led a team of 8 at Acme ', ''] }), document),
    ).toEqual([
      { text: 'QA Lead at Example Shop, 2019–2024', unsupported: [] },
      { text: 'Led a team of 8 at Acme', unsupported: ['8', 'acme'] },
    ]);
  });
});

describe('response schemas', () => {
  // The Claude API refuses these keywords in structured outputs with HTTP 400; the limits are checked by code instead.
  const unsupported = /"(maxItems|maxLength|minLength|minimum|maximum|multipleOf|not|oneOf)"|"minItems":(?![01]\b)/;

  it('send no constraint the Claude API refuses', () => {
    expect(JSON.stringify(buildTidyRequest(aboutMe, 'model-x').responseSchema)).not.toMatch(unsupported);
    expect(JSON.stringify(buildExtractRequest({ document: 'QA Lead', aboutMe: '' }, 'model-x').responseSchema)).not.toMatch(
      unsupported,
    );
  });

  it('still refuse more changes or facts than the limit, for one repair', () => {
    const many = Array.from({ length: 61 }, (_, index) => `Fact ${index}`);
    expect(() => parseExtract(result({ facts: many }), many.join('\n'))).toThrow(SchemaInvalidError);
  });
});
