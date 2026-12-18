import type { UserContext } from '@sabiobra/contracts';

/**
 * Criteria the user can add with one click, at different levels so the levels show. Those with a
 * rule are decided by code without a model (PROJECT.md §10.1); the others by the model, and their
 * text stays editable.
 */
export const CRITERION_TEMPLATES: { button: string; criterion: UserContext['criteria'][number] }[] = [
  {
    button: 'No citizenship or residency',
    criterion: {
      text: 'No citizenship, permanent residency or green card requirement',
      importance: 'dealbreaker',
      rule: { noConditions: ['citizenship', 'residency'] },
    },
  },
  {
    button: 'No clearance or export control',
    criterion: {
      text: 'No security clearance, export control (ITAR/EAR) or "US person" requirement',
      importance: 'dealbreaker',
      rule: { noConditions: ['security_clearance', 'export_control'] },
    },
  },
  {
    button: 'No relocation',
    criterion: { text: 'No mandatory relocation', importance: 'dealbreaker', rule: { noConditions: ['relocation'] } },
  },
  {
    button: 'Fully remote',
    criterion: { text: 'Fully remote work, with no office days', importance: 'important' },
  },
  {
    button: 'Time zone overlap',
    criterion: { text: 'Working hours fit the time zone in Background', importance: 'important' },
  },
  {
    button: 'Contractor or B2B',
    criterion: { text: 'Contractor or B2B engagement is possible', importance: 'important' },
  },
  {
    button: 'Salary stated',
    criterion: { text: 'The posting states the salary', importance: 'nice_to_have' },
  },
  {
    button: 'No on-call',
    criterion: { text: 'No on-call duty or weekend work', importance: 'nice_to_have' },
  },
  {
    button: 'Part-time',
    criterion: { text: 'Part-time work is possible', importance: 'nice_to_have' },
  },
];
