import { postingLanguage } from '@sabiobra/job-analyzer';
import { describe, expect, it } from 'vitest';
import { parseExpected } from './score-extraction';
import { parseFitFixture } from './score-fit';

const scenarios = import.meta.glob<string>('../../../tests/fixtures/fit/*.json', {
  query: '?raw',
  import: 'default',
  eager: true,
});
const labels = import.meta.glob<string>('../../../tests/fixtures/job-postings/*.expected.json', {
  query: '?raw',
  import: 'default',
  eager: true,
});

const pages = import.meta.glob<string>('../../../tests/fixtures/job-postings/*.html', {
  query: '?raw',
  import: 'default',
  eager: true,
});
const LANGUAGES: Record<string, string> = { en: 'English', es: 'Spanish' };

const cases = Object.entries(scenarios).map(([path, json]) => ({
  name: path.split('/').pop() ?? path,
  fixture: parseFitFixture(JSON.parse(json)),
}));

describe('fit eval fixtures', () => {
  it('exist', () => {
    expect(cases.length).toBeGreaterThanOrEqual(3);
  });

  // The extraction stands for a correct one, so it must hold the labelled requirements of its posting.
  it.each(cases)('$name lists the labelled requirements of its posting', ({ fixture }) => {
    const label = labels[`../../../tests/fixtures/job-postings/${fixture.posting}.expected.json`];
    expect(label).toBeDefined();
    const expected = parseExpected(JSON.parse(label ?? '{}'));

    expect(fixture.extraction.requirements.map(({ text, importance }) => ({ text, importance }))).toEqual(
      expected.requirements.map(({ text, importance }) => ({ text, importance })),
    );
    expect(fixture.extraction.eligibility.map(({ kind }) => kind)).toEqual(expected.eligibility.map(({ kind }) => kind));
  });

  // The criteria check reads the posting's language when no language is named: the one its page declares.
  it.each(cases)('$name gives the criteria check the language of its posting', ({ fixture }) => {
    const page = pages[`../../../tests/fixtures/job-postings/${fixture.posting}.html`] ?? '';
    const declared = /<html lang="(\w+)"/.exec(page)?.[1] ?? '';
    expect(postingLanguage(fixture.extraction)).toBe(LANGUAGES[declared]);
  });
});
