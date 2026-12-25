import { describe, expect, it } from 'vitest';
import { EMPTY_USER_CONTEXT, userContextSchema } from '@sabiobra/contracts';
import { CRITERION_TEMPLATES } from './criterion-templates';

describe('CRITERION_TEMPLATES', () => {
  it('are valid criteria, each with a title, with distinct titles and texts', () => {
    expect(userContextSchema.parse({ ...EMPTY_USER_CONTEXT, criteria: CRITERION_TEMPLATES }).criteria).toEqual(
      CRITERION_TEMPLATES,
    );
    expect(CRITERION_TEMPLATES.every((criterion) => criterion.title !== undefined)).toBe(true);
    expect(new Set(CRITERION_TEMPLATES.map(({ title }) => title)).size).toBe(CRITERION_TEMPLATES.length);
    expect(new Set(CRITERION_TEMPLATES.map(({ text }) => text)).size).toBe(CRITERION_TEMPLATES.length);
  });

  it('come at every level a criterion is checked at, so the user sees the levels', () => {
    expect(new Set(CRITERION_TEMPLATES.map(({ importance }) => importance))).toEqual(
      new Set(['dealbreaker', 'important', 'nice_to_have']),
    );
  });

  // Conditions check these from Background since 2026-12-25 (canvas page "Fit: two sides").
  it('leave citizenship, residency, clearance, export control and relocation to the conditions', () => {
    const legal = /citizen|residen|green card|clearance|export|relocat/i;
    expect(CRITERION_TEMPLATES.filter((criterion) => legal.test(criterion.text))).toEqual([]);
  });
});
