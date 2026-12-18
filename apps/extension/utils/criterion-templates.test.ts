import { describe, expect, it } from 'vitest';
import { EMPTY_USER_CONTEXT, userContextSchema } from '@sabiobra/contracts';
import { CRITERION_TEMPLATES } from './criterion-templates';

describe('CRITERION_TEMPLATES', () => {
  const criteria = CRITERION_TEMPLATES.map(({ criterion }) => criterion);

  it('are valid criteria with distinct buttons and texts', () => {
    expect(userContextSchema.parse({ ...EMPTY_USER_CONTEXT, criteria }).criteria).toEqual(criteria);
    expect(new Set(CRITERION_TEMPLATES.map(({ button }) => button)).size).toBe(CRITERION_TEMPLATES.length);
    expect(new Set(criteria.map(({ text }) => text)).size).toBe(criteria.length);
  });

  it('come at every level a criterion is checked at, so the user sees the levels', () => {
    expect(new Set(criteria.map(({ importance }) => importance))).toEqual(new Set(['dealbreaker', 'important', 'nice_to_have']));
  });

  it('check citizenship and residency, clearance and export control, and relocation by code, as dealbreakers', () => {
    const ruled = criteria.filter((criterion) => criterion.rule !== undefined);

    expect(ruled.map((criterion) => criterion.rule?.noConditions)).toEqual([
      ['citizenship', 'residency'],
      ['security_clearance', 'export_control'],
      ['relocation'],
    ]);
    expect(ruled.every((criterion) => criterion.importance === 'dealbreaker')).toBe(true);
  });
});
