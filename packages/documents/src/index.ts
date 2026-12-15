import fontkit from '@pdf-lib/fontkit';
import { cvDocumentSchema, documentStyleSchema, type CvDocument, type DocumentStyle, libraryDocumentSchema, type LibraryDocument } from '@sabiobra/contracts';
import { readLayout, UnsupportedLayoutError } from './layout-read';
import { extractPages, type PdfJs } from './pdf-extract';
import type { Fonts } from './render';
import type { Measure } from './text-layout';

export { UnsupportedLayoutError } from './layout-read';
export type { PdfJs } from './pdf-extract';
export { renderDocument, type Fonts } from './render';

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

export type ImportResult = { ok: true; document: LibraryDocument; pages: number } | { ok: false; reason: string };

/** Reads a PDF the user uploaded; what makes it unusable is returned as a reason to show them. */
export async function importDocument(data: Uint8Array, fileName: string, pdfjs: PdfJs, fonts: Fonts): Promise<ImportResult> {
  if (data.byteLength > MAX_PDF_BYTES) return { ok: false, reason: 'The file is larger than 5 MB.' };
  try {
    const { document, style, pages } = await readDocument(data, pdfjs, fonts);
    return { ok: true, document: libraryDocumentSchema.parse({ fileName, document, style }), pages };
  } catch (error) {
    if (error instanceof UnsupportedLayoutError) return { ok: false, reason: error.message };
    // pdf.js recreates worker errors on this side, so only their names survive.
    const name = error instanceof Error ? error.name : '';
    if (name === 'InvalidPDFException') return { ok: false, reason: 'This file is not a readable PDF.' };
    if (name === 'PasswordException') return { ok: false, reason: 'The PDF is password-protected. Upload a copy without a password.' };
    throw error;
  }
}
