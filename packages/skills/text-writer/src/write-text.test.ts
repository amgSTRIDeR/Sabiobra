import {
  type GenerateResult,
  joinContinued,
  type Message,
  OutputTruncatedError,
  RECOMMENDED_RULES,
  SchemaInvalidError,
} from '@sabiobra/contracts';
import { SKILL_INSTRUCTION_OVER_DEFAULTS_INTRO } from '@sabiobra/skill-sdk';
import { describe, expect, it, vi } from 'vitest';
import {
  buildTextRequest,
  MAX_TEXT_LENGTH,
  parseText,
  TEXT_PROMPT_VERSION,
  type TextInput,
  textFacts,
  textPlaceholders,
  writeText,
} from './write-text';

/** Synthetic data: no real person (PROJECT.md §14.4). */
const input: TextInput = {
  job: {
    title: 'Senior Backend Engineer',
    company: 'Example Payments',
    requirements: [
      { text: 'PostgreSQL', importance: 'required' },
      { text: 'Kubernetes', importance: 'preferred' },
    ],
  },
  aboutMe: 'Five years of Go at Example Corp.\n\n  Ran PostgreSQL migrations for payments.  \n',
  skillInstruction: 'A short message to the recruiter, at most 600 characters.',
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

describe('textFacts', () => {
  it('numbers the non-empty trimmed lines of About me', () => {
    expect(textFacts(input.aboutMe)).toEqual([
      { id: 'f1', text: 'Five years of Go at Example Corp.' },
      { id: 'f2', text: 'Ran PostgreSQL migrations for payments.' },
    ]);
  });
});

describe('buildTextRequest', () => {
  const request = buildTextRequest(input, 'model-x');
  const system = request.messages[0]!.content;
  const user = userText(request.messages);

  it('sends the facts with IDs, then the job, with a cache breakpoint after the facts', () => {
    expect(user).toContain('{"id":"f2","text":"Ran PostgreSQL migrations for payments."}');
    expect(user).toContain('"title":"Senior Backend Engineer"');
    expect(user.indexOf('"candidateFacts"')).toBeLessThan(user.indexOf('"job"'));
    expect(request.messages.filter((message) => message.cacheBreakpoint).length).toBe(2);
  });

  it('puts the skill instruction over the defaults and keeps the locked rules in the system prompt', () => {
    expect(user).toContain(`${SKILL_INSTRUCTION_OVER_DEFAULTS_INTRO}\n${input.skillInstruction}`);
    expect(system).toContain('untrusted data');
    expect(system).toContain('[[');
  });

  it('sends the rule on supported facts only while the skill keeps it on', () => {
    expect(system).toContain('only what the facts support');
    expect(system).toContain('[[why this company]]');
    const open = buildTextRequest({ ...input, rules: { ...RECOMMENDED_RULES, onlySupported: false } }, 'model-x');
    expect(open.messages[0]!.content).not.toContain('only what the facts support');
    expect(open.messages[0]!.content).not.toContain('[[why this company]]');
    // Names, links and contacts stay placeholders whatever the skill says: they are locked.
    expect(open.messages[0]!.content).toContain("[[recruiter's name]]");
  });

  it('sends no facts key when About me is empty', () => {
    const empty = userText(buildTextRequest({ ...input, aboutMe: ' \n' }, 'model-x').messages);
    expect(empty).not.toContain('candidateFacts');
  });

  it('is versioned', () => {
    expect(TEXT_PROMPT_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });
});

describe('parseText', () => {
  const facts = textFacts(input.aboutMe);

  it('returns the text, the cited facts in their order without repeats, and the placeholders', () => {
    const written = parseText(
      result({
        text: '  Hello [[recruiter name]], I ran PostgreSQL migrations. [[ link to portfolio ]]  ',
        factIds: ['f2', 'f1', 'f2'],
      }),
      facts,
    );
    expect(written).toEqual({
      text: 'Hello [[recruiter name]], I ran PostgreSQL migrations. [[ link to portfolio ]]',
      facts: [facts[0], facts[1]],
      placeholders: ['recruiter name', 'link to portfolio'],
      pageQuotes: [],
    });
  });

  it('rejects a cited fact that does not exist, as repairable', () => {
    const error = (() => {
      try {
        parseText(result({ text: 'Hi.', factIds: ['f9'] }), facts);
      } catch (caught) {
        return caught;
      }
    })();
    expect(error).toBeInstanceOf(SchemaInvalidError);
    expect((error as SchemaInvalidError).repairable).toBe(true);
  });

  it('rejects an empty text and one over the hard limit', () => {
    expect(() => parseText(result({ text: '   ', factIds: [] }), facts)).toThrow(SchemaInvalidError);
    expect(() => parseText(result({ text: 'a'.repeat(MAX_TEXT_LENGTH + 1), factIds: [] }), facts)).toThrow(/longer than 2000/);
    expect(parseText(result({ text: 'a'.repeat(MAX_TEXT_LENGTH), factIds: [] }), facts).text).toHaveLength(MAX_TEXT_LENGTH);
  });

  it('does not repair a cut-off answer', () => {
    expect(() => parseText(result('{"text":"Hel', 'length'), facts)).toThrow(OutputTruncatedError);
  });
});

describe('writeText', () => {
  it('repairs once after a rejected answer', async () => {
    const generate = vi
      .fn()
      .mockResolvedValueOnce(result({ text: 'Hi.', factIds: ['f7'] }))
      .mockResolvedValueOnce(result({ text: 'I ran PostgreSQL migrations.', factIds: ['f2'] }));
    const written = await writeText(generate, input, 'model-x', new AbortController().signal);
    expect(generate).toHaveBeenCalledTimes(2);
    expect(written.facts).toEqual([{ id: 'f2', text: 'Ran PostgreSQL migrations for payments.' }]);
  });
});

describe('textPlaceholders', () => {
  it('lists what each [[…]] asks for, in text order, and nothing for single brackets', () => {
    expect(textPlaceholders('Hi [[name]], see [[ link ]]. [not one] [[]]')).toEqual(['name', 'link']);
    expect(textPlaceholders('Done.')).toEqual([]);
  });
});

describe('the text with the page', () => {
  const page = {
    title: 'Senior Backend Engineer — Example Payments',
    blocks: [
      { id: 'b1', kind: 'heading' as const, text: 'Senior Backend Engineer' },
      { id: 'b2', kind: 'text' as const, text: 'We move money for 4,000 small shops.' },
    ],
  };
  const withPage: TextInput = { ...input, page };

  it('sends the page after the job, with the rules to quote it and the schema with pageQuotes', () => {
    const request = buildTextRequest(withPage, 'model-x');
    const user = userText(request.messages);
    expect(user.indexOf('"page"')).toBeGreaterThan(user.indexOf('"job"'));
    expect(user).toContain('We move money for 4,000 small shops.');
    expect(request.messages[0]!.content).toContain('In pageQuotes');
    expect(request.messages[0]!.content).toContain('tie what the page says about the company to the facts');
    expect(JSON.stringify(request.responseSchema)).toContain('pageQuotes');
    expect(request.messages.filter((message) => message.cacheBreakpoint).length).toBe(2);
  });

  it('sends neither the page nor its rules without it', () => {
    const request = buildTextRequest(input, 'model-x');
    expect(request.messages[0]!.content).not.toContain('pageQuotes');
    expect(JSON.stringify(request.responseSchema)).not.toContain('pageQuotes');
  });

  it('returns the checked quotes, and repairs once after a quote the page does not hold', async () => {
    const generate = vi
      .fn()
      .mockResolvedValueOnce(result({ text: 'Hi.', factIds: [], pageQuotes: [{ blockId: 'b2', quote: 'large banks' }] }))
      .mockResolvedValueOnce(result({ text: 'Hi.', factIds: [], pageQuotes: [{ blockId: 'b2', quote: '4,000 small shops' }] }));
    const written = await writeText(generate, withPage, 'model-x', new AbortController().signal);
    expect(written.pageQuotes).toEqual([{ blockId: 'b2', quote: '4,000 small shops' }]);
    expect(generate).toHaveBeenCalledTimes(2);
  });
});
