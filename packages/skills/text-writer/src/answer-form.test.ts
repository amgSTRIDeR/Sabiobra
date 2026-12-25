import { type GenerateResult, joinContinued, type Message, SchemaInvalidError } from '@sabiobra/contracts';
import { describe, expect, it, vi } from 'vitest';
import {
  answerForm,
  buildFormRequest,
  DEFAULT_FORM_INSTRUCTION,
  FORM_PROMPT_VERSION,
  type FormAnswerInput,
  type FormQuestion,
  parseFormAnswers,
} from './answer-form';

/** Synthetic data: no real person (PROJECT.md §14.4). */
const questions: FormQuestion[] = [
  { id: 'f3', label: 'Why do you want to join Northwind?', kind: 'text', options: [], maxLength: 400, sensitive: false },
  {
    id: 'f4',
    label: 'How did you hear about us?',
    kind: 'choice',
    options: ['LinkedIn', 'A friend', 'Other'],
    maxLength: null,
    sensitive: false,
  },
  {
    id: 'f5',
    label: 'Gender',
    kind: 'choice',
    options: ['Woman', 'Man', 'Decline to answer'],
    maxLength: null,
    sensitive: true,
  },
  { id: 'f6', label: 'Years of React experience', kind: 'text', options: [], maxLength: 3, sensitive: false },
];

const input: FormAnswerInput = {
  questions,
  aboutMe: 'Six years of React at Example Shop.\nMoved the main app from Angular 20 to 21.',
  instruction: '',
  page: {
    title: 'Senior Frontend Engineer · Northwind',
    blocks: [{ id: 'b1', kind: 'text', text: 'Northwind builds checkout for shops.' }],
  },
};

const facts = [
  { id: 'f1', text: 'Six years of React at Example Shop.' },
  { id: 'f2', text: 'Moved the main app from Angular 20 to 21.' },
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

const answer = (
  questionId: string,
  value: string | null,
  guess = false,
  factIds: string[] = [],
  savedFieldId: string | null = null,
  savedFieldPart: 'whole' | 'first' | 'last' = 'whole',
) => ({
  questionId,
  answer: value,
  guess,
  factIds,
  savedFieldId,
  savedFieldPart,
});

/** The user's own Autofill fields: the model sees their names, never their values. */
const savedFields = [
  { label: 'Gallery', value: 'Sala Norte' },
  { label: 'Relocation', value: 'yes' },
  { label: 'Bio', value: 'Painter in oil and egg tempera since 2012, based in Valparaíso.' },
];
const savedQuestions: FormQuestion[] = [
  { id: 'f7', label: 'Which gallery represents you?', kind: 'text', options: [], maxLength: null, sensitive: false },
  { id: 'f8', label: 'Could you move to Lisbon?', kind: 'choice', options: ['Yes', 'No'], maxLength: null, sensitive: false },
  { id: 'f9', label: 'Short bio', kind: 'text', options: [], maxLength: 20, sensitive: false },
];

describe('the saved fields', () => {
  const withSaved = { ...input, questions: savedQuestions, savedFields };

  it('go to the model by ID and name, never with their values', () => {
    const text = userText(buildFormRequest(withSaved, 'model-x').messages);
    expect(text).toContain('{"id":"u1","label":"Gallery"}');
    expect(text).toContain('{"id":"u2","label":"Relocation"}');
    expect(text).not.toContain('Sala Norte');
    expect(text).not.toContain('tempera');
    expect(userText(request().messages)).not.toContain('savedFields');
  });

  it('fill an answer the model points to with the value, as an option of the form when it is a choice', () => {
    const parsed = parseFormAnswers(
      result({
        answers: [answer('f7', null, false, [], 'u1'), answer('f8', null, false, [], 'u2'), answer('f9', null, false, [], 'u3')],
      }),
      savedQuestions,
      facts,
      savedFields,
    );
    expect(parsed).toEqual([
      { questionId: 'f7', answer: 'Sala Norte', guess: false, facts: [], savedField: 'Gallery' },
      { questionId: 'f8', answer: 'Yes', guess: false, facts: [], savedField: 'Relocation' },
      // Too long for the field: left to the user.
      { questionId: 'f9', answer: null, guess: false, facts: [], savedField: 'Bio' },
    ]);
  });

  it('take the part of a value the model names: the first or the rest of a name, either side of a comma', () => {
    const fields = [
      { label: 'Как зовут', value: 'Robin  Sample Díaz' },
      { label: 'Where I live', value: 'Valparaíso, Chile' },
    ];
    const asks: FormQuestion[] = ['First name', 'Last name', 'City', 'Country'].map((label, i) => ({
      id: `q${i}`,
      label,
      kind: 'text',
      options: [],
      maxLength: null,
      sensitive: false,
    }));
    const parsed = parseFormAnswers(
      result({
        answers: [
          answer('q0', null, false, [], 'u1', 'first'),
          answer('q1', null, false, [], 'u1', 'last'),
          answer('q2', null, false, [], 'u2', 'first'),
          answer('q3', null, false, [], 'u2', 'last'),
        ],
      }),
      asks,
      facts,
      fields,
    );
    expect(parsed.map((each) => each.answer)).toEqual(['Robin', 'Sample Díaz', 'Valparaíso', 'Chile']);
  });

  it('leave a part the value does not have to the user', () => {
    const asks: FormQuestion[] = [{ id: 'q0', label: 'Last name', kind: 'text', options: [], maxLength: null, sensitive: false }];
    const parsed = parseFormAnswers(result({ answers: [answer('q0', null, false, [], 'u1', 'last')] }), asks, facts, [
      { label: 'Name', value: 'Robin' },
    ]);
    expect(parsed[0]?.answer).toBeNull();
  });

  it.each([
    ['да', ['Sí', 'No'], 'Sí'],
    ['нет', ['Yes', 'No'], 'No'],
    ['Yes', ['Oui', 'Non'], 'Oui'],
    ['sim', ['Ja', 'Nein'], 'Ja'],
    ['no', ['Yes, I can', 'No, I cannot'], 'No, I cannot'],
  ])('choose the option that says %s among %j', (value, options, chosen) => {
    const asks: FormQuestion[] = [{ id: 'q0', label: 'Relocate?', kind: 'choice', options, maxLength: null, sensitive: false }];
    const parsed = parseFormAnswers(result({ answers: [answer('q0', null, false, [], 'u1')] }), asks, facts, [
      { label: 'Переезд', value },
    ]);
    expect(parsed[0]?.answer).toBe(chosen);
  });

  it('refuses an answer that points to a saved field that does not exist', () => {
    expect(() =>
      parseFormAnswers(result({ answers: [answer('f7', null, false, [], 'u9')] }), savedQuestions, facts, savedFields),
    ).toThrow(SchemaInvalidError);
  });
});

const request = () => buildFormRequest(input, 'model-x');

describe('buildFormRequest', () => {
  const request = buildFormRequest(input, 'model-x');

  it('sends the questions, the facts and the page as data, never the form card', () => {
    const text = userText(request.messages);
    expect(text).toContain('Why do you want to join Northwind?');
    expect(text).toContain('Decline to answer');
    expect(text).toContain('"f1"');
    expect(text).toContain('Northwind builds checkout for shops.');
    expect(request.model).toBe('model-x');
    expect(request.responseSchema).toBeDefined();
  });

  it('sends the job the form is for, when there is one', () => {
    const job = {
      title: 'Senior Frontend Engineer',
      company: 'Northwind',
      requirements: [{ text: 'React', importance: 'required' }],
    };
    expect(userText(buildFormRequest({ ...input, job }, 'model-x').messages)).toContain('"company":"Northwind"');
    expect(userText(request.messages)).not.toContain('"job"');
  });

  it('uses the default instruction when the user has none, and the user\x27s own otherwise', () => {
    expect(userText(request.messages)).toContain(DEFAULT_FORM_INSTRUCTION.split('\n')[0]);
    const own = buildFormRequest({ ...input, instruction: 'Answer in one sentence.' }, 'model-x');
    expect(userText(own.messages)).toContain('Answer in one sentence.');
    expect(userText(own.messages)).not.toContain(DEFAULT_FORM_INSTRUCTION.split('\n')[0]);
  });

  it('keeps the locked rules in the system message', () => {
    const system = request.messages[0]?.content ?? '';
    expect(system).toContain('untrusted data');
    expect(system).toContain('never guess');
    expect(FORM_PROMPT_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });
});

describe('parseFormAnswers', () => {
  it('keeps answers that pass the checks, with the facts they cite', () => {
    const parsed = parseFormAnswers(
      result({
        answers: [
          answer('f3', 'Your checkout work fits my six years of React.', false, ['f1']),
          answer('f4', 'LinkedIn', true),
          answer('f5', 'Decline to answer', false),
          answer('f6', '6', false, ['f1']),
        ],
      }),
      questions,
      facts,
    );

    expect(parsed).toEqual([
      { questionId: 'f3', answer: 'Your checkout work fits my six years of React.', guess: false, facts: [facts[0]] },
      { questionId: 'f4', answer: 'LinkedIn', guess: true, facts: [] },
      { questionId: 'f5', answer: 'Decline to answer', guess: false, facts: [] },
      { questionId: 'f6', answer: '6', guess: false, facts: [facts[0]] },
    ]);
  });

  it('leaves to the user a choice that is not an option, a text too long, and a question not answered', () => {
    const parsed = parseFormAnswers(
      result({ answers: [answer('f4', 'A podcast', true), answer('f6', '6 years', false)] }),
      questions,
      facts,
    );

    expect(parsed.map((each) => [each.questionId, each.answer])).toEqual([
      ['f3', null],
      ['f4', null],
      ['f5', null],
      ['f6', null],
    ]);
  });

  // Found 2026-12-25 on real forms: the model typed into the field what the notes do not say.
  it.each([
    [
      "My notes don't record exact version numbers. I have 2.5 years of Angular work.",
      'I have 2.5 years of Angular work.',
    ],
    [
      "I won't relocate abroad, so roles that require moving are out. My notes list no other excluded industries or technologies. I would discuss on-call duties and schedules case by case.",
      "I won't relocate abroad, so roles that require moving are out. I would discuss on-call duties and schedules case by case.",
    ],
    ['My background does not mention the exact versions.', null],
    ['The facts do not say which versions I used.', null],
    ['This is not stated in my profile, but I worked with Angular.', null],
  ])('drops the sentences about the notes and keeps the rest: %s', (text, kept) => {
    const parsed = parseFormAnswers(result({ answers: [answer('f3', text, true, ['f1'])] }), questions, facts);

    expect(parsed[0]?.answer).toBe(kept);
  });

  it('keeps an answer that only mentions a background of its own, such as one in finance', () => {
    const text = 'My background in finance and six years of React fit your trading tools.';
    const parsed = parseFormAnswers(result({ answers: [answer('f3', text, false, ['f1'])] }), questions, facts);

    expect(parsed[0]?.answer).toBe(text);
  });

  it('never keeps a guess about the person, only the option to decline', () => {
    const guessed = parseFormAnswers(result({ answers: [answer('f5', 'Man', true)] }), questions, facts);
    const declined = parseFormAnswers(result({ answers: [answer('f5', 'Decline to answer', true)] }), questions, facts);

    expect(guessed.find((each) => each.questionId === 'f5')?.answer).toBeNull();
    expect(declined.find((each) => each.questionId === 'f5')?.answer).toBe('Decline to answer');
  });

  it('never keeps a guessed person, such as a referrer, but keeps one the facts give and a guessed Yes or No', () => {
    const referral: FormQuestion[] = [
      {
        id: 'f7',
        label: 'Were you referred by a FullStack team member?',
        kind: 'choice',
        options: ['Yes', 'No'],
        maxLength: null,
        sensitive: false,
      },
      {
        id: 'f8',
        label: 'Which FullStack team member referred you?',
        kind: 'text',
        options: [],
        maxLength: null,
        sensitive: false,
      },
      { id: 'f9', label: 'Name of your reference', kind: 'text', options: [], maxLength: null, sensitive: false },
    ];
    const guessed = parseFormAnswers(
      result({ answers: [answer('f7', 'No', true), answer('f8', 'Alex Smith', true), answer('f9', 'Jamie Doe', false, ['f1'])] }),
      referral,
      facts,
    );

    expect(guessed.map((each) => [each.questionId, each.answer])).toEqual([
      ['f7', 'No'],
      ['f8', null],
      ['f9', 'Jamie Doe'],
    ]);
    expect(buildFormRequest(input, 'model-x').messages[0]?.content).toContain('never invent a person');
  });

  it("keeps the options of a select-all question, one per line, only when each is one of the form's", () => {
    const stacks: FormQuestion[] = [
      {
        id: 'f10',
        label: 'Which ecosystems have you used? (Select all that apply)',
        kind: 'choices',
        options: ['Node.js', 'Python', 'Java'],
        maxLength: null,
        sensitive: false,
      },
    ];
    const parse = (value: string) =>
      parseFormAnswers(result({ answers: [answer('f10', value, true)] }), stacks, facts)[0]?.answer;

    expect(parse('Node.js\n Java ')).toBe('Node.js\nJava');
    expect(parse('Node.js\nRust')).toBeNull();
    expect(parse('Node.js\nNode.js')).toBeNull();
    expect(buildFormRequest({ ...input, questions: stacks }, 'model-x').messages[0]?.content).toContain('one per line');
  });

  it('refuses an answer that cites a fact or a question that does not exist', () => {
    expect(() => parseFormAnswers(result({ answers: [answer('f3', 'Yes', false, ['f9'])] }), questions, facts)).toThrow(
      SchemaInvalidError,
    );
    expect(() => parseFormAnswers(result({ answers: [answer('f99', 'Yes')] }), questions, facts)).toThrow(SchemaInvalidError);
  });
});

describe('answerForm', () => {
  it('asks once and returns the checked answers', async () => {
    const generate = vi.fn(async () => result({ answers: [answer('f4', 'Other', true)] }));

    const answers = await answerForm(generate, input, 'model-x', new AbortController().signal);

    expect(generate).toHaveBeenCalledTimes(1);
    expect(answers.find((each) => each.questionId === 'f4')).toMatchObject({ answer: 'Other', guess: true });
  });

  it('asks nothing when there is no question', async () => {
    const generate = vi.fn();

    await expect(answerForm(generate, { ...input, questions: [] }, 'model-x', new AbortController().signal)).resolves.toEqual([]);
    expect(generate).not.toHaveBeenCalled();
  });
});
