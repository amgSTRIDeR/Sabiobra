import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { TEST_FONTS } from './fonts.test-data';
import { readLetter, renderLetter, UnsupportedLayoutError } from './index';
import { SAMPLE_LETTER, SAMPLE_LETTER_STYLE } from './letter-sample.test-data';

const fonts = TEST_FONTS;

function expectClose(actual: unknown, expected: unknown, path = 'style', tolerance = 0.6) {
  if (typeof expected === 'number') {
    expect(Math.abs((actual as number) - expected), `${path}: ${String(actual)} vs ${expected}`).toBeLessThanOrEqual(tolerance);
  } else if (expected !== null && typeof expected === 'object') {
    for (const key of Object.keys(expected)) {
      expectClose(
        (actual as Record<string, unknown>)?.[key],
        (expected as Record<string, unknown>)[key],
        `${path}.${key}`,
        tolerance,
      );
    }
  } else {
    expect(actual, path).toEqual(expected);
  }
}

describe('renderLetter → readLetter', () => {
  it('reads back the paragraphs, links and the sign-off lines it rendered', async () => {
    const pdf = await renderLetter(SAMPLE_LETTER, SAMPLE_LETTER_STYLE, fonts);

    const { document, pages } = await readLetter(pdf, pdfjs, fonts);

    expect(document).toEqual(SAMPLE_LETTER);
    expect(pages).toBe(1);
  });

  it('measures the style it rendered with', async () => {
    const pdf = await renderLetter(SAMPLE_LETTER, SAMPLE_LETTER_STYLE, fonts);

    const { style } = await readLetter(pdf, pdfjs, fonts);

    expectClose(style, SAMPLE_LETTER_STYLE);
  });

  it('keeps a design without a header rule, left-aligned, with tighter spacing', async () => {
    const plain = {
      ...SAMPLE_LETTER_STYLE,
      name: { size: 18, align: 'left' as const },
      headerLines: { ...SAMPLE_LETTER_STYLE.headerLines, align: 'left' as const },
      headerRule: null,
      afterHeader: 30,
      body: { size: 10.5, lineGap: 13 },
      paragraphGap: 20,
      link: { underline: false },
    };
    const pdf = await renderLetter(SAMPLE_LETTER, plain, fonts);

    const { document, style } = await readLetter(pdf, pdfjs, fonts);

    expect(document).toEqual(SAMPLE_LETTER);
    expectClose(style, { ...plain, colors: { ...plain.colors, rule: plain.colors.text } });
  });

  it('rejects a PDF without a text layer', async () => {
    const empty = await PDFDocument.create();
    empty.addPage();

    await expect(readLetter(await empty.save(), pdfjs, fonts)).rejects.toBeInstanceOf(UnsupportedLayoutError);
  });
});
