import type { UserContext } from '@sabiobra/contracts';

/**
 * Criteria the user can add with one click, at different levels so the levels show; the button
 * names each by its title. Those with a rule are decided by code without a model (PROJECT.md
 * §10.1); the others by the model, and their text stays editable.
 */
export const CRITERION_TEMPLATES: UserContext['criteria'] = [
  {
    title: 'No citizenship or residency',
    text: 'No citizenship, permanent residency or green card requirement',
    importance: 'dealbreaker',
    rule: { noConditions: ['citizenship', 'residency'] },
    topic: 'other',
  },
  {
    title: 'No clearance or export control',
    text: 'No security clearance, export control (ITAR/EAR) or "US person" requirement',
    importance: 'dealbreaker',
    rule: { noConditions: ['security_clearance', 'export_control'] },
    topic: 'other',
  },
  {
    title: 'No relocation',
    text: 'No mandatory relocation',
    importance: 'dealbreaker',
    rule: { noConditions: ['relocation'] },
    topic: 'other',
  },
  { title: 'Fully remote', text: 'Fully remote work, with no office days', importance: 'important', topic: 'format' },
  { title: 'Time zone overlap', text: 'Working hours fit the time zone in Background', importance: 'important', topic: 'format' },
  { title: 'Contractor or B2B', text: 'Contractor or B2B engagement is possible', importance: 'important', topic: 'contract' },
  { title: 'Salary stated', text: 'The posting states the salary', importance: 'nice_to_have', topic: 'money' },
  { title: 'No on-call', text: 'No on-call duty or weekend work', importance: 'nice_to_have', topic: 'schedule' },
  { title: 'Part-time', text: 'Part-time work is possible', importance: 'nice_to_have', topic: 'contract' },
];
