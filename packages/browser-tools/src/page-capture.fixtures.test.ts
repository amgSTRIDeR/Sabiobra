// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { z } from '@sabiobra/contracts/zod';
import backendExpected from '../../../tests/fixtures/job-postings/backend-engineer.expected.json?raw';
import backendHtml from '../../../tests/fixtures/job-postings/backend-engineer.html?raw';
import analystExpected from '../../../tests/fixtures/job-postings/data-analyst.expected.json?raw';
import analystHtml from '../../../tests/fixtures/job-postings/data-analyst.html?raw';
import designerExpected from '../../../tests/fixtures/job-postings/product-designer.expected.json?raw';
import designerHtml from '../../../tests/fixtures/job-postings/product-designer.html?raw';
import fullStackExpected from '../../../tests/fixtures/job-postings/full-stack-engineer.expected.json?raw';
import fullStackHtml from '../../../tests/fixtures/job-postings/full-stack-engineer.html?raw';
import montevideoExpected from '../../../tests/fixtures/job-postings/frontend-engineer-montevideo.expected.json?raw';
import montevideoHtml from '../../../tests/fixtures/job-postings/frontend-engineer-montevideo.html?raw';
import linkedinExpected from '../../../tests/fixtures/job-postings/linkedin-style.expected.json?raw';
import linkedinHtml from '../../../tests/fixtures/job-postings/linkedin-style.html?raw';
import noiseExpected from '../../../tests/fixtures/job-postings/job-board-noise.expected.json?raw';
import noiseHtml from '../../../tests/fixtures/job-postings/job-board-noise.html?raw';
import qaOnlyExpected from '../../../tests/fixtures/job-postings/qa-engineer-brazil-only.expected.json?raw';
import qaOnlyHtml from '../../../tests/fixtures/job-postings/qa-engineer-brazil-only.html?raw';
import supportLabelExpected from '../../../tests/fixtures/job-postings/support-engineer-brazil-label.expected.json?raw';
import supportLabelHtml from '../../../tests/fixtures/job-postings/support-engineer-brazil-label.html?raw';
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

const FIXTURES = [
  { name: 'backend-engineer', html: backendHtml, expected: backendExpected },
  { name: 'data-analyst', html: analystHtml, expected: analystExpected },
  { name: 'product-designer', html: designerHtml, expected: designerExpected },
  { name: 'full-stack-engineer', html: fullStackHtml, expected: fullStackExpected },
  { name: 'linkedin-style', html: linkedinHtml, expected: linkedinExpected },
  { name: 'job-board-noise', html: noiseHtml, expected: noiseExpected },
  { name: 'frontend-engineer-montevideo', html: montevideoHtml, expected: montevideoExpected },
  { name: 'support-engineer-brazil-label', html: supportLabelHtml, expected: supportLabelExpected },
  { name: 'qa-engineer-brazil-only', html: qaOnlyHtml, expected: qaOnlyExpected },
];

/** Replaces the test window's document with the fixture, keeping the window for getComputedStyle. */
function loadPage(html: string): void {
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  document.replaceChild(document.adoptNode(parsed.documentElement), document.documentElement);
}

describe.each(FIXTURES)('job posting fixture $name', ({ html, expected: expectedJson }) => {
  const expected = expectedSchema.parse(JSON.parse(expectedJson));
  loadPage(html);
  const capture = capturePage(document, DEFAULT_CAPTURE_LIMITS);
  const blockTexts = capture.blocks.map((block) => block.text);

  it('is captured whole, in English', () => {
    expect(capture.truncated).toBe(false);
    expect(capture.language).toBe('en');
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
