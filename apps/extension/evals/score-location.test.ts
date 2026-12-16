import { describe, expect, it } from 'vitest';
import { parseLocationFixture, scoreLocation } from './score-location';

const scenarios = import.meta.glob<string>('../../../tests/fixtures/location/*.json', {
  query: '?raw',
  import: 'default',
  eager: true,
});

const fixture = parseLocationFixture({
  description: 'A country label',
  aboutMe: 'Location: Montevideo, Uruguay.',
  extraction: {
    title: null,
    company: null,
    workMode: { modes: ['remote'], sourceBlockIds: ['b2'] },
    location: { text: 'Brazil (Remote)', sourceBlockIds: ['b2'] },
    employmentType: null,
    schedule: null,
    salary: null,
    eligibility: [],
    requirements: [],
  },
  eligibility: [{ expected: 'unknown', why: 'A label' }],
  criteria: [{ text: 'I can work from Uruguay', importance: 'dealbreaker', expected: ['unclear', 'met'], why: 'A label' }],
});

describe('location fixtures', () => {
  it.each(Object.entries(scenarios))('%s is a valid scenario', (_path, json) => {
    expect(() => parseLocationFixture(JSON.parse(json))).not.toThrow();
  });

  it('need one expected check per condition', () => {
    expect(() => parseLocationFixture({ ...fixture, eligibility: [] })).toThrow(/one expected check per condition/);
  });
});

describe('scoreLocation', () => {
  it('counts statuses among the accepted ones and names the wrong ones by their labels', () => {
    expect(scoreLocation(fixture, ['fails'], ['met'])).toEqual({
      eligibility: { correct: 0, expected: 1, wrong: [{ text: 'Brazil (Remote)', got: 'fails', expected: 'unknown' }] },
      criteria: { correct: 1, expected: 1, wrong: [] },
    });
  });
});
