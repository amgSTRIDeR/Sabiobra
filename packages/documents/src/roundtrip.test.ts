import type { DocumentStyle } from '@sabiobra/contracts';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { describe, expect, it } from 'vitest';
import { TEST_FONTS } from './fonts.test-data';
import { readDocument, renderDocument, UnsupportedLayoutError } from './index';
import { SAMPLE_CV, SAMPLE_STYLE } from './sample.test-data';

const fonts = TEST_FONTS;

/** Every number of the measured style within `tolerance` points of the rendered one. */
function expectStyleClose(actual: DocumentStyle, expected: DocumentStyle, tolerance = 0.6) {
  const walk = (a: unknown, e: unknown, path: string) => {
    if (typeof e === 'number') {
      expect(typeof a, path).toBe('number');
      expect(Math.abs((a as number) - e), `${path}: ${String(a)} vs ${e}`).toBeLessThanOrEqual(tolerance);
    } else if (e !== null && typeof e === 'object') {
      for (const key of Object.keys(e))
        walk((a as Record<string, unknown>)?.[key], (e as Record<string, unknown>)[key], `${path}.${key}`);
    } else {
      expect(a, path).toEqual(e);
    }
  };
  walk(actual, expected, 'style');
}

describe('renderDocument → readDocument', () => {
  it('reads back the content it rendered', async () => {
    const pdf = await renderDocument(SAMPLE_CV, SAMPLE_STYLE, fonts);

    const { document } = await readDocument(pdf, pdfjs, fonts);

    expect(document).toEqual(SAMPLE_CV);
  });

  it('measures the style it rendered with', async () => {
    const pdf = await renderDocument(SAMPLE_CV, SAMPLE_STYLE, fonts);

    const { style } = await readDocument(pdf, pdfjs, fonts);

    expectStyleClose(style, SAMPLE_STYLE);
  });

  it('keeps a different design: left-aligned header, no rules, no underlines', async () => {
    const plain: DocumentStyle = {
      ...SAMPLE_STYLE,
      colors: { text: '#000000', link: '#000000', rule: '#000000' },
      name: { size: 18, align: 'left' },
      headerLines: {
        align: 'left',
        lines: [
          { size: 10, gap: 14 },
          { size: 10, gap: 12 },
          { size: 10, gap: 12 },
        ],
      },
      heading: { size: 12, gapBefore: 20, gapAfter: 16, rule: null },
      body: { size: 10.5, lineGap: 13 },
      blockGap: 14,
      entryGap: 16,
      link: { underline: false },
    };
    const pdf = await renderDocument(SAMPLE_CV, plain, fonts);

    const result = await readDocument(pdf, pdfjs, fonts);

    expect(result.document).toEqual(SAMPLE_CV);
    expectStyleClose(result.style, plain);
  });

  it('continues on the next page when the content is longer than one page', async () => {
    const long = structuredClone(SAMPLE_CV);
    const experience = long.sections[2]!;
    for (let index = 0; index < 60; index += 1) {
      experience.blocks.push({
        kind: 'bullet',
        runs: [{ text: `Delivered improvement number ${index + 1} to the billing service.` }],
      });
    }
    const pdf = await renderDocument(long, SAMPLE_STYLE, fonts);

    const result = await readDocument(pdf, pdfjs, fonts);

    expect(result.pages).toBe(2);
    expect(result.document).toEqual(long);
  });
});

describe('readDocument', () => {
  it('rejects a PDF without a text layer', async () => {
    const { PDFDocument } = await import('pdf-lib');
    const empty = await PDFDocument.create();
    empty.addPage([612, 792]);

    await expect(readDocument(await empty.save(), pdfjs, fonts)).rejects.toBeInstanceOf(UnsupportedLayoutError);
  });

  it('rejects two text columns side by side', async () => {
    const { PDFDocument, StandardFonts } = await import('pdf-lib');
    const pdf = await PDFDocument.create();
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const page = pdf.addPage([612, 792]);
    page.drawText('Jordan Rivera', { x: 36, y: 740, size: 20, font });
    for (let line = 0; line < 20; line += 1) {
      page.drawText(`Left column line ${line}`, { x: 36, y: 700 - line * 12, size: 10, font });
      page.drawText(`Right column line ${line}`, { x: 330, y: 700 - line * 12, size: 10, font });
    }

    await expect(readDocument(await pdf.save(), pdfjs, fonts)).rejects.toBeInstanceOf(UnsupportedLayoutError);
  });
});

describe('readDocument on PDFs made by a browser', () => {
  it('splits dates off an entry when the gap is drawn as one whitespace item', async () => {
    const { PDFDocument } = await import('pdf-lib');
    const fontkit = (await import('@pdf-lib/fontkit')).default;
    const pdf = await PDFDocument.create();
    pdf.registerFontkit(fontkit);
    const bold = await pdf.embedFont(fonts.bold);
    const regular = await pdf.embedFont(fonts.regular);
    const page = pdf.addPage([612, 792]);
    page.drawText('Jordan Rivera', { x: 240, y: 748, size: 21, font: bold });
    page.drawText('EXPERIENCE', { x: 36, y: 700, size: 12, font: bold });
    // A browser draws the gap as a run of spaces in the same font, as wide as the gap.
    const title = 'Software Engineer | Example Corp';
    const dates = 'Jan 2021 - Present';
    const titleWidth = bold.widthOfTextAtSize(title, 10);
    const datesX = 576 - bold.widthOfTextAtSize(dates, 10);
    const spaces = ' '.repeat(Math.floor((datesX - 36 - titleWidth) / bold.widthOfTextAtSize(' ', 10)));
    page.drawText(title + spaces + dates, { x: 36, y: 684, size: 10, font: bold });
    page.drawText('Built payment APIs in Go.', { x: 36, y: 672, size: 10, font: regular });

    const { document } = await readDocument(await pdf.save(), pdfjs, fonts);

    expect(document.sections[0]?.blocks[0]).toEqual({
      kind: 'entry',
      title: [{ text: title, bold: true }],
      dates: [{ text: dates, bold: true }],
    });
  });
});
