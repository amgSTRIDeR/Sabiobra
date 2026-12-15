import { describe, expect, it } from 'vitest';
import { EMPTY_USER_CONTEXT, userContextSchema } from '@sabiobra/contracts';
import { CRITERION_TEMPLATES } from './criterion-templates';

describe('CRITERION_TEMPLATES', () => {
  it('are valid dealbreakers, each checked by a rule', () => {
    const criteria = CRITERION_TEMPLATES.map(({ criterion }) => criterion);

    expect(userContextSchema.parse({ ...EMPTY_USER_CONTEXT, criteria }).criteria).toEqual(criteria);
    expect(criteria.every((criterion) => criterion.importance === 'dealbreaker' && criterion.rule !== undefined)).toBe(true);
  });

  it('rule out citizenship and residency, clearance and export control, and relocation', () => {
    expect(CRITERION_TEMPLATES.map(({ criterion }) => criterion.rule?.noConditions)).toEqual([
      ['citizenship', 'residency'],
      ['security_clearance', 'export_control'],
      ['relocation'],
    ]);
  });
});
