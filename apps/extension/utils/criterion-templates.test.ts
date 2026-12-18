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

  it('check citizenship and residency, clearance and export control, and relocation by code, as dealbreakers', () => {
    const ruled = CRITERION_TEMPLATES.filter((criterion) => criterion.rule !== undefined);

    expect(ruled.map((criterion) => criterion.rule?.noConditions)).toEqual([
      ['citizenship', 'residency'],
      ['security_clearance', 'export_control'],
      ['relocation'],
    ]);
    expect(ruled.every((criterion) => criterion.importance === 'dealbreaker')).toBe(true);
  });
});
