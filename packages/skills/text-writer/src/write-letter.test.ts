import {
  type GenerateResult,
  joinContinued,
  type LetterDocument,
  type Message,
  OutputTruncatedError,
  RECOMMENDED_RULES,
  SchemaInvalidError,
} from '@sabiobra/contracts';
import { SKILL_INSTRUCTION_OVER_DEFAULTS_INTRO } from '@sabiobra/skill-sdk';
import { describe, expect, it, vi } from 'vitest';
import {
  buildLetterRequest,
  LETTER_PROMPT_VERSION,
  type LetterInput,
  MAX_LETTER_LENGTH,
  parseLetter,
  writeLetter,
} from './write-letter';
import { textFacts } from './write-text';

/** Synthetic data: no real person (PROJECT.md §14.4). */
const sample: LetterDocument = {
  version: 1,
  header: {
    name: 'Jordan Rivera',
    lines: [[{ text: 'jordan@example.com', link: 'mailto:jordan@example.com' }]],
  },
  paragraphs: [
    [[{ text: 'Dear Hiring Manager,' }]],
    [[{ text: 'I am writing about the ' }, { text: 'Data Engineer', bold: true }, { text: ' role at Old Company.' }]],
    [[{ text: 'Best regards,' }], [{ text: 'Jordan Rivera' }]],
  ],
};

const input: LetterInput = {
  job: {
    title: 'Senior Backend Engineer',
    company: 'Example Payments',
    requirements: [{ text: 'PostgreSQL', importance: 'required' }],
  },
  aboutMe: 'Five years of Go at Example Corp.\nRan PostgreSQL migrations for payments.',
  base: { kind: 'letter', document: sample },
  today: '2026-12-17',
  skillInstruction: 'Mention that I can start in March.',
};

function userText(messages: Message[]): string {
  return joinContinued(messages.slice(1))
    .map((message) => message.content)
    .join('');
}

function result(content: unknown, finishReason: string | null = 'stop'): GenerateResult {
  return {
    content: typeof content === 'string' ? content : JSON.stringify(content),
    finishReason,
    usage: { promptTokens: null, outputTokens: null, totalDurationMs: null },
  };
}

describe('buildLetterRequest', () => {
  const request = buildLetterRequest(input, 'model-x');
  const system = request.messages[0]!.content;
  const user = userText(request.messages);

  it('sends the facts and the sample letter before the job and the date, with cache breakpoints after both', () => {
    expect(user).toContain('{"id":"f2","text":"Ran PostgreSQL migrations for payments."}');
    expect(user).toContain(
      '"sampleLetter":[["Dear Hiring Manager,"],["I am writing about the Data Engineer role at Old Company."],["Best regards,","Jordan Rivera"]]',
    );
    expect(user.indexOf('"candidateFacts"')).toBeLessThan(user.indexOf('"sampleLetter"'));
    expect(user.indexOf('"sampleLetter"')).toBeLessThan(user.indexOf('"job"'));
    expect(user).toContain('"today":"2026-12-17"');
    expect(request.messages.filter((message) => message.cacheBreakpoint).length).toBe(3);
  });

  it('does not send the header of the sample: code keeps it', () => {
    expect(user).not.toContain('jordan@example.com');
  });

  it('puts the skill instruction over the defaults and keeps the locked rules in the system prompt', () => {
    expect(user).toContain(`${SKILL_INSTRUCTION_OVER_DEFAULTS_INTRO}\n${input.skillInstruction}`);
    expect(system).toContain('untrusted data');
    expect(system).toContain('[[');
  });

  it('sends each recommended rule only while the skill keeps it on, the length in words of the sample', () => {
    expect(system).toContain('only what the facts support');
    expect(system).toContain('about 20 words');
    expect(system).toContain('[[why this company]]');
    const open = buildLetterRequest(
      { ...input, rules: { ...RECOMMENDED_RULES, onlySupported: false, keepLength: false } },
      'model-x',
    ).messages[0]!.content;
    expect(open).not.toContain('only what the facts support');
    expect(open).not.toContain('about 20 words');
    expect(open).not.toContain('[[why this company]]');
    expect(open).toContain("[[recruiter's name]]");
  });

  it('sends no facts key when About me is empty', () => {
    const empty = userText(buildLetterRequest({ ...input, aboutMe: ' \n' }, 'model-x').messages);
    expect(empty).not.toContain('candidateFacts');
  });

  it('is versioned', () => {
    expect(LETTER_PROMPT_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });
});

describe('buildLetterRequest without a PDF sample', () => {
  const header = { name: 'Jordan Rivera', lines: [] };
  const textBase = {
    ...input,
    base: { kind: 'text', text: 'Hi team,\n\nI build data tools that people enjoy.\n\nCheers,\nJordan', header },
  } satisfies LetterInput;
  const noBase = { ...input, base: { kind: 'none', header } } satisfies LetterInput;

  it('sends a text sample as it is, without the name, and its length for "keep the length"', () => {
    const request = buildLetterRequest(textBase, 'model-x');
    const user = userText(request.messages);
    expect(user).toContain('"sampleLetter":"Hi team,\\n\\nI build data tools that people enjoy.\\n\\nCheers,\\nJordan"');
    // The name comes from the form card, which is never part of a prompt: code signs the letter.
    expect(user).not.toContain('Jordan Rivera');
    expect(request.messages[0]!.content).toContain('about 10 words');
    expect(request.messages[0]!.content).toContain('Follow the sample letter');
  });

  it('writes without a sample by the default structure, with no length to keep', () => {
    const request = buildLetterRequest(noBase, 'model-x');
    const system = request.messages[0]!.content;
    const user = userText(request.messages);
    expect(user).not.toContain('sampleLetter');
    expect(user).not.toContain('Jordan Rivera');
    expect(system).not.toContain('Keep the length');
    expect(system).not.toContain('Follow the sample letter');
    expect(system).toContain('three or four short paragraphs');
    expect(request.messages.filter((message) => message.cacheBreakpoint).length).toBe(2);
  });

  it('writes the letter under the given header and signs it with the name there', async () => {
    const generate = vi.fn().mockResolvedValueOnce(result({ paragraphs: [['Hi.'], ['Best regards,']], factIds: [] }));
    const written = await writeLetter(generate, noBase, 'model-x', new AbortController().signal);
    expect(written.document.header).toEqual(header);
    expect(written.document.paragraphs.at(-1)).toEqual([[{ text: 'Best regards,' }], [{ text: 'Jordan Rivera' }]]);
  });

  it('does not sign twice when the letter already ends with the name, and signs a placeholder name too', () => {
    const facts = textFacts(input.aboutMe);
    const signed = parseLetter(result({ paragraphs: [['Hi.'], ['Best,', 'Jordan Rivera']], factIds: [] }), header, facts, {
      sign: true,
    });
    expect(signed.document.paragraphs.at(-1)).toEqual([[{ text: 'Best,' }], [{ text: 'Jordan Rivera' }]]);

    const unnamed = { name: '[[your name]]', lines: [] };
    const placeholder = parseLetter(result({ paragraphs: [['Hi.'], ['Best,']], factIds: [] }), unnamed, facts, { sign: true });
    expect(placeholder.document.paragraphs.at(-1)).toEqual([[{ text: 'Best,' }], [{ text: '[[your name]]' }]]);
  });

  it('leaves a PDF sample letter to sign itself, as the sample does', () => {
    const facts = textFacts(input.aboutMe);
    const written = parseLetter(result({ paragraphs: [['Best,', 'Jordan']], factIds: [] }), sample.header, facts);
    expect(written.document.paragraphs).toEqual([[[{ text: 'Best,' }], [{ text: 'Jordan' }]]]);
  });
});
describe('parseLetter', () => {
  const facts = textFacts(input.aboutMe);

  it('puts the given header and returns the paragraphs as plain lines, the cited facts and the placeholders', () => {
    const written = parseLetter(
      result({
        paragraphs: [
          ['Dear [[hiring manager name]],'],
          ['  I ran PostgreSQL migrations.  ', ''],
          ['Best regards,', 'Jordan Rivera'],
        ],
        factIds: ['f2'],
      }),
      sample.header,
      facts,
    );
    expect(written.document).toEqual({
      version: 1,
      header: sample.header,
      paragraphs: [
        [[{ text: 'Dear [[hiring manager name]],' }]],
        [[{ text: 'I ran PostgreSQL migrations.' }]],
        [[{ text: 'Best regards,' }], [{ text: 'Jordan Rivera' }]],
      ],
    });
    expect(written.facts).toEqual([facts[1]]);
    expect(written.placeholders).toEqual(['hiring manager name']);
  });

  it('rejects an empty letter, an empty paragraph, a letter over the bound and an unknown fact', () => {
    expect(() => parseLetter(result({ paragraphs: [], factIds: [] }), sample.header, facts)).toThrow(SchemaInvalidError);
    expect(() => parseLetter(result({ paragraphs: [['Hi.'], [' ']], factIds: [] }), sample.header, facts)).toThrow(
      /empty paragraph/,
    );
    expect(() =>
      parseLetter(result({ paragraphs: [['a'.repeat(MAX_LETTER_LENGTH + 1)]], factIds: [] }), sample.header, facts),
    ).toThrow(/longer than/);
    expect(() => parseLetter(result({ paragraphs: [['Hi.']], factIds: ['f9'] }), sample.header, facts)).toThrow(/fact/);
  });

  it('rejects more paragraphs or lines than a letter holds', () => {
    const many = Array.from({ length: 41 }, () => ['Hi.']);
    expect(() => parseLetter(result({ paragraphs: many, factIds: [] }), sample.header, facts)).toThrow(SchemaInvalidError);
    const tall = [Array.from({ length: 21 }, () => 'Hi.')];
    expect(() => parseLetter(result({ paragraphs: tall, factIds: [] }), sample.header, facts)).toThrow(SchemaInvalidError);
  });

  it('does not repair a cut-off answer', () => {
    expect(() => parseLetter(result('{"paragraphs":[["Hel', 'length'), sample.header, facts)).toThrow(OutputTruncatedError);
  });
});

describe('writeLetter', () => {
  it('repairs once after a rejected answer', async () => {
    const generate = vi
      .fn()
      .mockResolvedValueOnce(result({ paragraphs: [['Hi.']], factIds: ['f7'] }))
      .mockResolvedValueOnce(result({ paragraphs: [['I ran PostgreSQL migrations.']], factIds: ['f2'] }));
    const written = await writeLetter(generate, input, 'model-x', new AbortController().signal);
    expect(generate).toHaveBeenCalledTimes(2);
    expect(written.document.paragraphs).toEqual([[[{ text: 'I ran PostgreSQL migrations.' }]]]);
  });
});

describe('the letter with the page', () => {
  const page = {
    title: 'Senior Backend Engineer — Example Payments',
    blocks: [{ id: 'b2', kind: 'text' as const, text: 'We move money for 4,000 small shops.' }],
  };

  it('sends the page after the job and asks for quotes of it, keeping the cache breakpoints', () => {
    const request = buildLetterRequest({ ...input, page }, 'model-x');
    const user = userText(request.messages);
    expect(user.indexOf('"page"')).toBeGreaterThan(user.indexOf('"job"'));
    expect(request.messages[0]!.content).toContain('In pageQuotes');
    expect(request.messages[0]!.content).toContain('tie what the page says about the company to the facts');
    expect(request.messages[0]!.content).not.toContain('instead of making one up.\n- Where the letter needs a reason');
    expect(JSON.stringify(request.responseSchema)).toContain('pageQuotes');
    expect(buildLetterRequest(input, 'model-x').responseSchema).not.toEqual(request.responseSchema);
  });

  it('returns the checked quotes, and repairs a quote the page does not hold', async () => {
    const generate = vi
      .fn()
      .mockResolvedValueOnce(result({ paragraphs: [['Hi.']], factIds: [], pageQuotes: [{ blockId: 'b2', quote: 'banks' }] }))
      .mockResolvedValueOnce(
        result({ paragraphs: [['Hi.']], factIds: [], pageQuotes: [{ blockId: 'b2', quote: 'small shops' }] }),
      );
    const written = await writeLetter(generate, { ...input, page }, 'model-x', new AbortController().signal);
    expect(written.pageQuotes).toEqual([{ blockId: 'b2', quote: 'small shops' }]);
    expect(generate).toHaveBeenCalledTimes(2);
  });

  it('has no quotes without the page', () => {
    const written = parseLetter(result({ paragraphs: [['Hi.']], factIds: [] }), sample.header, textFacts(input.aboutMe));
    expect(written.pageQuotes).toEqual([]);
  });
});
