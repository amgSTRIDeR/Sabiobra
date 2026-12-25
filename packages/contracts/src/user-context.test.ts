import { describe, expect, it } from 'vitest';
import { EMPTY_USER_CONTEXT, userContextSchema } from './user-context';

const valid = {
  version: 2,
  aboutMe: '5 years of TypeScript and Node.js\nLive in Peru, Peruvian citizen',
  criteria: [
    { text: 'Remote work from Peru is allowed', importance: 'dealbreaker' },
    { text: 'Fully remote, not hybrid', importance: 'important' },
  ],
};

describe('userContextSchema', () => {
  it('accepts a filled context and the empty default', () => {
    expect(userContextSchema.parse(valid)).toEqual(valid);
    expect(userContextSchema.parse(EMPTY_USER_CONTEXT)).toEqual(EMPTY_USER_CONTEXT);
  });

  // Ready criteria with a rule (citizenship, residency, clearance, export control, relocation) went on
  // 2026-12-25: Conditions check those from Background, so stored ones are dropped when read.
  it('drops a criterion with a rule when read, on or off, and keeps the others as they are', () => {
    const context = {
      ...valid,
      criteria: [
        { text: 'No citizenship requirement', importance: 'dealbreaker', rule: { noConditions: ['citizenship', 'residency'] } },
        ...valid.criteria,
        { text: 'No mandatory relocation', importance: 'off', rule: { noConditions: ['relocation'] } },
      ],
    };

    expect(userContextSchema.parse(context).criteria).toEqual(valid.criteria);
  });

  it('accepts a criterion with the topic the user chose, and refuses a topic it does not know', () => {
    const criterion = { text: 'The posting states the salary', importance: 'nice_to_have', topic: 'money' };
    expect(userContextSchema.parse({ ...valid, criteria: [criterion] }).criteria[0]).toEqual(criterion);
    expect(() => userContextSchema.parse({ ...valid, criteria: [{ ...criterion, topic: 'travel' }] })).toThrow();
  });

  it('accepts a criterion with a short title, trimmed, and one without', () => {
    const criteria = [
      { title: '  Fully remote ', text: 'Fully remote work, with no office days', importance: 'important' },
      { text: 'No on-call duty', importance: 'nice_to_have' },
    ];

    expect(userContextSchema.parse({ ...valid, criteria }).criteria).toEqual([
      { title: 'Fully remote', text: 'Fully remote work, with no office days', importance: 'important' },
      { text: 'No on-call duty', importance: 'nice_to_have' },
    ]);
  });

  it('trims criterion text', () => {
    const context = { ...valid, criteria: [{ text: '  Remote  ', importance: 'nice_to_have' }] };

    expect(userContextSchema.parse(context).criteria[0]?.text).toBe('Remote');
  });

  it.each([
    ['an unknown version', { ...valid, version: 3 }],
    // Replaced by skill instructions (ADR 0004); version 1 is migrated on load.
    ['a default run instruction', { ...valid, defaultRunInstruction: 'x' }],
    ['an unknown importance', { ...valid, criteria: [{ text: 'Remote', importance: 'must' }] }],
    ['a blank criterion title', { ...valid, criteria: [{ title: '  ', text: 'Remote', importance: 'important' }] }],
    [
      'a criterion title over 60 characters',
      { ...valid, criteria: [{ title: 'x'.repeat(61), text: 'Remote', importance: 'important' }] },
    ],
    ['a blank criterion', { ...valid, criteria: [{ text: '   ', importance: 'important' }] }],
    ['a criterion over 300 characters', { ...valid, criteria: [{ text: 'x'.repeat(301), importance: 'important' }] }],
    ['more than 20 criteria', { ...valid, criteria: Array.from({ length: 21 }, () => valid.criteria[0]) }],
    ['"about me" over 4000 characters', { ...valid, aboutMe: 'x'.repeat(4001) }],
    ['an extra field', { ...valid, password: 'x' }],
    ['a rule without conditions', { ...valid, criteria: [{ text: 'x', importance: 'important', rule: { noConditions: [] } }] }],
    // Where the job hires needs judgement, so no rule decides it.
    [
      'a rule on the hiring location',
      { ...valid, criteria: [{ text: 'x', importance: 'important', rule: { noConditions: ['hiring_location'] } }] },
    ],
  ])('rejects %s', (_case, input) => {
    expect(userContextSchema.safeParse(input).success).toBe(false);
  });
});
