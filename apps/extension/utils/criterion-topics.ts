import type { CriterionTopic, UserContext } from '@sabiobra/contracts';

/** The topics in the panel's order; a criterion whose words say none of them is Other. */
export const CRITERION_TOPICS: { id: CriterionTopic; label: string }[] = [
  { id: 'format', label: 'Format' },
  { id: 'contract', label: 'Contract' },
  { id: 'money', label: 'Money' },
  { id: 'schedule', label: 'Schedule' },
  { id: 'role', label: 'Role and company' },
  { id: 'other', label: 'Other' },
];

/**
 * Words that tell a topic, in English, Russian and Spanish, tried in this order: "hours fit the
 * time zone" is about the format, not the schedule. Word stems, so one covers its forms.
 */
const TOPIC_WORDS: [CriterionTopic, RegExp][] = [
  [
    'format',
    /\b(remote|office|hybrid|on-?site|travel|time ?zones?)|удал[её]н|офис|гибрид|командиров|часов\S* пояс|remot|oficina|presencial/i,
  ],
  [
    'contract',
    /\b(contract\w*|b2b|freelanc\w*|full-?time|part-?time|permanent (?:role|position|job|contract)|employment)\b|договор|контракт|занятост|полн\S* день|частичн|contrato/i,
  ],
  ['money', /\b(salary|pay|paid|compensation|equity|bonus|rate|usd|eur)\b|[$€£]|зарплат|оплат|доход|salari|sueldo/i],
  [
    'schedule',
    /\b(on-?call|weekends?|hours|schedule|shifts?|overtime|flexible)\b|дежурств|выходн|график|смен|переработ|horario/i,
  ],
  [
    'role',
    /\b(senior|junior|lead|manager|role|title|stack|industr\w*|company|startup|team|language|seniority)\b|роль|должност|стек|компани|команд|язык|индустр|empresa/i,
  ],
];

/** The topic the user chose, else the first one its words tell, else Other. */
export function topicOf(criterion: Pick<UserContext['criteria'][number], 'text' | 'topic'>): CriterionTopic {
  if (criterion.topic !== undefined) return criterion.topic;
  return TOPIC_WORDS.find(([, words]) => words.test(criterion.text))?.[0] ?? 'other';
}
