import fontkit from '@pdf-lib/fontkit';
import { cvDocumentSchema, documentStyleSchema, type CvDocument, type DocumentStyle } from '@sabiobra/contracts';
import { readLayout } from './layout-read';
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
