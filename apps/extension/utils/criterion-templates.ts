import type { UserContext } from '@sabiobra/contracts';

/**
 * Criteria the user can add with one click, at different levels so the levels show; the button
 * names each by its title, under its topic. Citizenship, residency, clearance, export control and
 * relocation are not among them: Conditions check those from Background (2026-12-25).
 */
export const CRITERION_TEMPLATES: UserContext['criteria'] = [
  { title: 'Fully remote', text: 'Fully remote work, with no office days', importance: 'important', topic: 'format' },
  { title: 'Time zone overlap', text: 'Working hours fit the time zone in Background', importance: 'important', topic: 'format' },
  { title: 'Contractor or B2B', text: 'Contractor or B2B engagement is possible', importance: 'dealbreaker', topic: 'contract' },
  { title: 'Salary stated', text: 'The posting states the salary', importance: 'nice_to_have', topic: 'money' },
  { title: 'No on-call', text: 'No on-call duty or weekend work', importance: 'nice_to_have', topic: 'schedule' },
  { title: 'Part-time', text: 'Part-time work is possible', importance: 'nice_to_have', topic: 'contract' },
];
