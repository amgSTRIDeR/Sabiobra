import { describe, expect, it } from 'vitest';
import { EMPTY_USER_CONTEXT, MAX_RUN_INSTRUCTION_LENGTH, userContextSchema } from './user-context';

const valid = {
  version: 1,
  aboutMe: '5 years of TypeScript and Node.js\nLive in Uruguay, Uruguayan citizen',
  criteria: [
    { text: 'Remote work from Uruguay is allowed', importance: 'dealbreaker' },
    { text: 'Fully remote, not hybrid', importance: 'important' },
  ],
  defaultRunInstruction: 'Point out security clearance requirements.',
};

describe('userContextSchema', () => {
  it('accepts a filled context and the empty default', () => {
    expect(userContextSchema.parse(valid)).toEqual(valid);
    expect(userContextSchema.parse(EMPTY_USER_CONTEXT)).toEqual(EMPTY_USER_CONTEXT);
  });

  it('accepts a criterion checked by a rule, and criteria saved without one', () => {
    const rule = { noConditions: ['citizenship', 'residency'] };
    const context = {
      ...valid,
      criteria: [{ text: 'No citizenship requirement', importance: 'dealbreaker', rule }, ...valid.criteria],
    };

    expect(userContextSchema.parse(context).criteria[0]).toEqual({
      text: 'No citizenship requirement',
      importance: 'dealbreaker',
      rule,
    });
  });

  it('trims criterion text', () => {
    const context = { ...valid, criteria: [{ text: '  Remote  ', importance: 'nice_to_have' }] };

    expect(userContextSchema.parse(context).criteria[0]?.text).toBe('Remote');
  });

  it.each([
    ['an unknown version', { ...valid, version: 2 }],
    ['an unknown importance', { ...valid, criteria: [{ text: 'Remote', importance: 'must' }] }],
    ['a blank criterion', { ...valid, criteria: [{ text: '   ', importance: 'important' }] }],
    ['a criterion over 300 characters', { ...valid, criteria: [{ text: 'x'.repeat(301), importance: 'important' }] }],
    ['more than 20 criteria', { ...valid, criteria: Array.from({ length: 21 }, () => valid.criteria[0]) }],
    ['"about me" over 4000 characters', { ...valid, aboutMe: 'x'.repeat(4001) }],
    ['a run instruction over the limit', { ...valid, defaultRunInstruction: 'x'.repeat(MAX_RUN_INSTRUCTION_LENGTH + 1) }],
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
