import fontkit from '@pdf-lib/fontkit';
import {
  cvDocumentSchema,
  documentStyleSchema,
  type CvDocument,
  type DocumentStyle,
  libraryDocumentSchema,
  libraryLetterSchema,
  letterDocumentSchema,
  letterStyleSchema,
  type LetterDocument,
  type LetterStyle,
  type LibraryDocument,
  type LibraryLetter,
} from '@sabiobra/contracts';
import { readLayout, UnsupportedLayoutError } from './layout-read';
import { readLetterLayout } from './letter-read';
import { extractPages, type PdfJs } from './pdf-extract';
import type { Fonts } from './render';
import type { Measure } from './text-layout';

export { UnsupportedLayoutError } from './layout-read';
export type { PdfJs } from './pdf-extract';
export { renderDocument, renderLetter, type Fonts } from './render';

/**
 * Reads a single-column PDF into document content and its measured style (ADR 0003). The result
 * is validated: a PDF is untrusted input.
 */
export async function readDocument(
  data: Uint8Array,
  pdfjs: PdfJs,
  fonts: Fonts,
): Promise<{ document: CvDocument; style: DocumentStyle; pages: number }> {
  const pages = await extractPages(data, pdfjs);
  const { document, style } = readLayout(pages, unitMeasure(fonts));
  return { document: cvDocumentSchema.parse(document), style: documentStyleSchema.parse(style), pages: pages.length };
}

/** Text width at size 1 in the bundled fonts, which are metric-compatible with Arial and Helvetica. */
function unitMeasure(fonts: Fonts): Measure {
  const regular = fontkit.create(fonts.regular);
  const bold = fontkit.create(fonts.bold);
  return (text, isBold) => {
    const font = isBold ? bold : regular;
    return font.layout(text).advanceWidth / font.unitsPerEm;
  };
}

export const MAX_PDF_BYTES = 5 * 1024 * 1024;

export type ImportResult<T> = { ok: true; document: T; pages: number } | { ok: false; reason: string };

/** Reads a CV the user uploaded; what makes it unusable is returned as a reason to show them. */
export function importDocument(
  data: Uint8Array,
  fileName: string,
  pdfjs: PdfJs,
  fonts: Fonts,
): Promise<ImportResult<LibraryDocument>> {
  return importPdf(data, async () => {
    const { document, style, pages } = await readDocument(data, pdfjs, fonts);
    return { document: libraryDocumentSchema.parse({ fileName, document, style }), pages };
  });
}

/** Reads a cover letter the user uploaded, like `importDocument`. */
export function importLetter(
  data: Uint8Array,
  fileName: string,
  pdfjs: PdfJs,
  fonts: Fonts,
): Promise<ImportResult<LibraryLetter>> {
  return importPdf(data, async () => {
    const { document, style, pages } = await readLetter(data, pdfjs, fonts);
    return { document: libraryLetterSchema.parse({ fileName, document, style }), pages };
  });
}

async function importPdf<T>(data: Uint8Array, read: () => Promise<{ document: T; pages: number }>): Promise<ImportResult<T>> {
  if (data.byteLength > MAX_PDF_BYTES) return { ok: false, reason: 'The file is larger than 5 MB.' };
  try {
    return { ok: true, ...(await read()) };
  } catch (error) {
    if (error instanceof UnsupportedLayoutError) return { ok: false, reason: error.message };
    // pdf.js recreates worker errors on this side, so only their names survive.
    const name = error instanceof Error ? error.name : '';
    if (name === 'InvalidPDFException') return { ok: false, reason: 'This file is not a readable PDF.' };
    if (name === 'PasswordException')
      return { ok: false, reason: 'The PDF is password-protected. Upload a copy without a password.' };
    throw error;
  }
}

/** Reads a single-column cover letter into its header, paragraphs and measured style (ADR 0003). */
export async function readLetter(
  data: Uint8Array,
  pdfjs: PdfJs,
  fonts: Fonts,
): Promise<{ document: LetterDocument; style: LetterStyle; pages: number }> {
  const pages = await extractPages(data, pdfjs);
  const { document, style } = readLetterLayout(pages, unitMeasure(fonts));
  return { document: letterDocumentSchema.parse(document), style: letterStyleSchema.parse(style), pages: pages.length };
}
