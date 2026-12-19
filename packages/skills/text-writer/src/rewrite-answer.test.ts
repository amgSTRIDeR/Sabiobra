import { type GenerateResult, joinContinued, type Message, SchemaInvalidError } from '@sabiobra/contracts';
import { describe, expect, it, vi } from 'vitest';
import { buildRewriteRequest, parseRewrite, type RewriteInput, rewriteAnswer } from './rewrite-answer';

/** Synthetic data: no real person (PROJECT.md §14.4). */
const input: RewriteInput = {
  question: { id: 'f3', label: 'Describe a recent project.', kind: 'text', options: [], maxLength: 300, sensitive: false },
  current: 'I built the checkout of Example Shop in Angular.',
  note: 'Add that I moved the app from Angular 20 to 21',
  aboutMe: 'Six years of frontend at Example Shop.\nBuilt the checkout in Angular.',
  instruction: 'Answer briefly.',
  page: null,
};

const facts = [
  { id: 'f1', text: 'Six years of frontend at Example Shop.' },
  { id: 'f2', text: 'Built the checkout in Angular.' },
];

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

describe('buildRewriteRequest', () => {
  it('sends the question, the current answer, the note as a fact and Background, with the instruction', () => {
    const request = buildRewriteRequest(input, 'model-x');
    const text = userText(request.messages);

    expect(text).toContain('Describe a recent project.');
    expect(text).toContain('I built the checkout of Example Shop in Angular.');
    expect(text).toContain('"n1"');
    expect(text).toContain('Add that I moved the app from Angular 20 to 21');
    expect(text).toContain('"f2"');
    expect(text).toContain('Answer briefly.');
    expect(request.messages[0]?.content).toContain('only this answer');
  });

  it('sends the job the form is for, when there is one', () => {
    const job = { title: 'Senior Frontend Engineer', company: 'Northwind', requirements: [] };
    expect(userText(buildRewriteRequest({ ...input, job }, 'model-x').messages)).toContain('"company":"Northwind"');
  });
});

describe('parseRewrite', () => {
  it('returns the new answer, the facts it cites with the note, and the fact of the note for Background', () => {
    const parsed = parseRewrite(
      result({
        answer: 'I built the checkout of Example Shop in Angular and moved it from Angular 20 to 21.',
        factIds: ['f2', 'n1'],
        noteFact: 'Moved the Example Shop app from Angular 20 to 21.',
      }),
      input,
      facts,
    );

    expect(parsed).toEqual({
      answer: 'I built the checkout of Example Shop in Angular and moved it from Angular 20 to 21.',
      facts: [facts[1], { id: 'n1', text: input.note }],
      noteFact: 'Moved the Example Shop app from Angular 20 to 21.',
    });
  });

  it('keeps the fact of the note on one line, and none when the note gives no fact', () => {
    const oneLine = parseRewrite(
      result({ answer: 'Shorter.', factIds: [], noteFact: ' Moved the app\nto Angular 21. ' }),
      input,
      facts,
    );
    const none = parseRewrite(result({ answer: 'Shorter.', factIds: [], noteFact: null }), input, facts);

    expect(oneLine.noteFact).toBe('Moved the app to Angular 21.');
    expect(none.noteFact).toBeNull();
  });

  it('refuses an empty answer, one over the field length, and a fact that does not exist, for one repair', () => {
    for (const answer of [
      { answer: '  ', factIds: [], noteFact: null },
      { answer: 'x'.repeat(301), factIds: [], noteFact: null },
      { answer: 'Fine.', factIds: ['f9'], noteFact: null },
    ]) {
      expect(() => parseRewrite(result(answer), input, facts)).toThrow(SchemaInvalidError);
    }
  });
});

describe('rewriteAnswer', () => {
  it('repairs once and returns the checked answer', async () => {
    const generate = vi
      .fn()
      .mockResolvedValueOnce(result({ answer: 'x'.repeat(301), factIds: [], noteFact: null }))
      .mockResolvedValueOnce(result({ answer: 'Moved the app to Angular 21.', factIds: ['n1'], noteFact: null }));

    const rewritten = await rewriteAnswer(generate, input, 'model-x', new AbortController().signal);

    expect(generate).toHaveBeenCalledTimes(2);
    expect(rewritten.answer).toBe('Moved the app to Angular 21.');
  });
});
