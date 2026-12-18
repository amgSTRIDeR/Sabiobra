import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { TEST_FONTS } from './fonts.test-data';
import {
  importDocument,
  importLetter,
  importPdf,
  importPdfAs,
  MAX_PDF_BYTES,
  readPdfText,
  renderDocument,
  renderLetter,
} from './index';
import { SAMPLE_LETTER, SAMPLE_LETTER_STYLE } from './letter-sample.test-data';
import { SAMPLE_CV, SAMPLE_STYLE } from './sample.test-data';

describe('importDocument', () => {
  it('turns an uploaded PDF into a library document with its file name', async () => {
    const pdf = await renderDocument(SAMPLE_CV, SAMPLE_STYLE, TEST_FONTS);

    const result = await importDocument(pdf, 'Jordan_Rivera_CV.pdf', pdfjs, TEST_FONTS);

    expect(result).toMatchObject({ ok: true, pages: 1, document: { fileName: 'Jordan_Rivera_CV.pdf', document: SAMPLE_CV } });
  });

  it('explains why a PDF without text cannot be used', async () => {
    const empty = await PDFDocument.create();
    empty.addPage();

    await expect(importDocument(await empty.save(), 'scan.pdf', pdfjs, TEST_FONTS)).resolves.toEqual({
      ok: false,
      reason: 'The PDF has no text layer. Scanned documents are not supported.',
    });
  });

  it('rejects a file that is not a PDF', async () => {
    const notPdf = new TextEncoder().encode('Jordan Rivera, Backend Engineer');

    await expect(importDocument(notPdf, 'cv.pdf', pdfjs, TEST_FONTS)).resolves.toEqual({
      ok: false,
      reason: 'This file is not a readable PDF.',
    });
  });

  it('rejects a file over the size limit without reading it', async () => {
    const huge = new Uint8Array(MAX_PDF_BYTES + 1);

    await expect(importDocument(huge, 'cv.pdf', pdfjs, TEST_FONTS)).resolves.toEqual({
      ok: false,
      reason: 'The file is larger than 5 MB.',
    });
  });
});

describe('importLetter', () => {
  it('turns an uploaded letter into a library letter with its file name', async () => {
    const pdf = await renderLetter(SAMPLE_LETTER, SAMPLE_LETTER_STYLE, TEST_FONTS);

    const result = await importLetter(pdf, 'Jordan_Rivera_Cover_Letter.pdf', pdfjs, TEST_FONTS);

    expect(result).toMatchObject({
      ok: true,
      pages: 1,
      document: { fileName: 'Jordan_Rivera_Cover_Letter.pdf', document: SAMPLE_LETTER },
    });
  });

  it('rejects a file that is not a PDF with the same reason as a CV', async () => {
    await expect(importLetter(new TextEncoder().encode('Hello'), 'letter.pdf', pdfjs, TEST_FONTS)).resolves.toEqual({
      ok: false,
      reason: 'This file is not a readable PDF.',
    });
  });
});

describe('importPdf', () => {
  it('reads a CV as a document: it has sections with dated entries', async () => {
    const pdf = await renderDocument(SAMPLE_CV, SAMPLE_STYLE, TEST_FONTS);

    const result = await importPdf(pdf, 'cv.pdf', pdfjs, TEST_FONTS);

    expect(result).toMatchObject({ ok: true, kind: 'cv', document: { document: SAMPLE_CV } });
  });

  it('reads a letter as a letter', async () => {
    const pdf = await renderLetter(SAMPLE_LETTER, SAMPLE_LETTER_STYLE, TEST_FONTS);

    const result = await importPdf(pdf, 'letter.pdf', pdfjs, TEST_FONTS);

    expect(result).toMatchObject({ ok: true, kind: 'letter', document: { document: SAMPLE_LETTER } });
  });

  it('gives the reason when the PDF cannot be read either way', async () => {
    await expect(importPdf(new TextEncoder().encode('Hello'), 'x.pdf', pdfjs, TEST_FONTS)).resolves.toEqual({
      ok: false,
      reason: 'This file is not a readable PDF.',
    });
  });
});

describe('importPdfAs', () => {
  it('reads a PDF as the kind asked for', async () => {
    const pdf = await renderDocument(SAMPLE_CV, SAMPLE_STYLE, TEST_FONTS);

    const result = await importPdfAs(pdf, 'cv.pdf', 'cv', pdfjs, TEST_FONTS);

    expect(result).toMatchObject({ ok: true, kind: 'cv', document: { document: SAMPLE_CV } });
  });

  it('gives the reason and the file read as the other kind when it reads only as that', async () => {
    const pdf = await renderLetter(SAMPLE_LETTER, SAMPLE_LETTER_STYLE, TEST_FONTS);

    const result = await importPdfAs(pdf, 'letter.pdf', 'cv', pdfjs, TEST_FONTS);

    expect(result).toMatchObject({
      ok: false,
      reason: 'No section headings were found. Headings must be bold capitals.',
      other: { ok: true, kind: 'letter', document: { fileName: 'letter.pdf', document: SAMPLE_LETTER } },
    });
  });

  it('offers nothing else for a file that reads as neither', async () => {
    await expect(importPdfAs(new TextEncoder().encode('Hello'), 'x.pdf', 'letter', pdfjs, TEST_FONTS)).resolves.toEqual({
      ok: false,
      reason: 'This file is not a readable PDF.',
      other: null,
    });
  });
});

describe('readPdfText', () => {
  it('returns the text line by line, top to bottom', async () => {
    const pdf = await renderDocument(SAMPLE_CV, SAMPLE_STYLE, TEST_FONTS);

    const result = await readPdfText(pdf, pdfjs);

    expect(result.ok).toBe(true);
    const lines = result.ok ? result.text.split('\n') : [];
    expect(lines[0]).toBe('Jordan Rivera');
    expect(lines.indexOf('SUMMARY')).toBeLessThan(lines.indexOf('PROFESSIONAL EXPERIENCE'));
  });
});
