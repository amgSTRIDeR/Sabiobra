import { describe, expect, it } from 'vitest';
import { CRITERION_TEMPLATES } from './criterion-templates';
import { CRITERION_TOPICS, topicOf } from './criterion-topics';

const criterion = (text: string) => ({ text, importance: 'important' as const });

describe('topicOf', () => {
  it.each([
    ['Fully remote work, with no office days', 'format'],
    ['Working hours fit the time zone in Background', 'format'],
    ['Contractor or B2B engagement is possible', 'contract'],
    ['Part-time work is possible', 'contract'],
    ['Salary of at least EUR 60,000 a year', 'money'],
    ['No on-call duty or weekend work', 'schedule'],
    ['A senior role in a product company', 'role'],
    ['Удалённая работа без офиса', 'format'],
    ['Зарплата указана в вакансии', 'money'],
    ['Something the words do not tell', 'other'],
  ])('picks the topic of "%s" from its words', (text, topic) => {
    expect(topicOf(criterion(text))).toBe(topic);
  });

  it('keeps the topic the user chose over the one its words suggest', () => {
    expect(topicOf({ ...criterion('Fully remote work'), topic: 'schedule' })).toBe('schedule');
  });

  it('gives every ready criterion a topic of its own words', () => {
    for (const template of CRITERION_TEMPLATES) {
      expect(topicOf({ ...template, topic: undefined })).toBe(template.topic);
    }
  });
});

describe('CRITERION_TOPICS', () => {
  it('lists the topics in the panel order, Other last', () => {
    expect(CRITERION_TOPICS.map(({ id }) => id)).toEqual(['format', 'contract', 'money', 'schedule', 'role', 'other']);
  });
});
