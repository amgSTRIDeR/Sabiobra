// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { z } from '@sabiobra/contracts/zod';
import { capturePage, DEFAULT_CAPTURE_LIMITS } from './page-capture';

// Labels for synthetic postings; `evidence` is the exact text that states the item on the page.
const expectedSchema = z.strictObject({
  description: z.string().min(1),
  title: z.string().min(1),
  requirements: z
    .array(
      z.strictObject({
        text: z.string().min(1),
        importance: z.enum(['required', 'preferred', 'unclear']),
        evidence: z.string().min(1),
      }),
    )
    .min(1),
  /** Legal and geographic conditions on who can be hired. */
  eligibility: z
    .array(
      z.strictObject({
        kind: z.enum([
          'hiring_location',
          'relocation',
          'work_authorization',
          'visa_sponsorship',
          'citizenship',
          'residency',
          'security_clearance',
          'export_control',
          'other',
        ]),
        evidence: z.string().min(1),
      }),
    )
    .default([]),
  /** Duties, team practices and similar text on the page that must not be extracted as requirements. */
  notRequirements: z.array(z.string().min(1)).default([]),
  mustNotCapture: z.array(z.string().min(1)),
});

const DIR = '../../../tests/fixtures/job-postings/';
const pages = import.meta.glob<string>('../../../tests/fixtures/job-postings/*.html', {
  query: '?raw',
  import: 'default',
  eager: true,
});
const labels = import.meta.glob<string>('../../../tests/fixtures/job-postings/*.expected.json', {
  query: '?raw',
  import: 'default',
  eager: true,
});
const FIXTURES = Object.entries(pages).map(([path, html]) => {
  const name = path.slice(DIR.length, -'.html'.length);
  const expected = labels[`${DIR}${name}.expected.json`];
  if (expected === undefined) throw new Error(`No labels for the fixture ${name}`);
  return { name, html, expected, language: /<html lang="(\w+)"/.exec(html)?.[1] };
});

/** Replaces the test window's document with the fixture, keeping the window for getComputedStyle. */
function loadPage(html: string): void {
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  document.replaceChild(document.adoptNode(parsed.documentElement), document.documentElement);
}

describe.each(FIXTURES)('job posting fixture $name', ({ html, expected: expectedJson, language }) => {
  const expected = expectedSchema.parse(JSON.parse(expectedJson));
  loadPage(html);
  const capture = capturePage(document, DEFAULT_CAPTURE_LIMITS);
  const blockTexts = capture.blocks.map((block) => block.text);

  it('is captured whole, in the language its page declares', () => {
    expect(capture.truncated).toBe(false);
    expect(capture.language).toBe(language);
  });

  it('keeps the job title in a block', () => {
    expect(blockTexts.some((text) => text.includes(expected.title))).toBe(true);
  });

  const evidence = [...expected.requirements, ...expected.eligibility].map((item) => item.evidence);
  it.each([...evidence, ...expected.notRequirements].map((text) => [text]))(
    'has the evidence "%s" in exactly one block',
    (evidence) => {
      expect(blockTexts.filter((text) => text.includes(evidence))).toHaveLength(1);
    },
  );

  it.each(expected.mustNotCapture.map((text) => [text]))('never captures "%s"', (forbidden) => {
    expect(blockTexts.join('\n')).not.toContain(forbidden);
  });
});
