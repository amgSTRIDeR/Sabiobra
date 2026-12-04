import type { UserContext } from '@sabiobra/contracts';

/** Criteria the user can add with one click; their rules decide them without a model (PROJECT.md §10.1). */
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
];
