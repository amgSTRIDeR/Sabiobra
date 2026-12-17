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
import { extractPages, type PdfJs, type RawItem } from './pdf-extract';
import type { Fonts } from './render';
import type { Measure } from './text-layout';

export { UnsupportedLayoutError } from './layout-read';
export type { PdfJs } from './pdf-extract';
export { renderDocument, renderLetter, type Fonts } from './render';
export { NEUTRAL_LETTER_STYLE } from './neutral-letter';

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
  return guarded(data, async () => {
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
  return guarded(data, async () => {
    const { document, style, pages } = await readLetter(data, pdfjs, fonts);
    return { document: libraryLetterSchema.parse({ fileName, document, style }), pages };
  });
}

async function guarded<T>(data: Uint8Array, read: () => Promise<{ document: T; pages: number }>): Promise<ImportResult<T>> {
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

/**
 * Reads a PDF the user uploaded without saying what it is (ADR 0009): a document when it has
 * sections with dated entries, as a CV does; otherwise a letter when it reads as one; otherwise a
 * document when it reads as one at all.
 */
export async function importPdf(
  data: Uint8Array,
  fileName: string,
  pdfjs: PdfJs,
  fonts: Fonts,
): Promise<
  | { ok: true; kind: 'cv'; document: LibraryDocument; pages: number }
  | { ok: true; kind: 'letter'; document: LibraryLetter; pages: number }
  | { ok: false; reason: string }
> {
  const asDocument = await importDocument(data, fileName, pdfjs, fonts);
  const dated =
    asDocument.ok &&
    asDocument.document.document.sections.some((section) =>
      section.blocks.some((block) => block.kind === 'entry' && block.dates.length > 0),
    );
  if (asDocument.ok && dated) return { ...asDocument, kind: 'cv' };
  const asLetter = await importLetter(data, fileName, pdfjs, fonts);
  if (asLetter.ok) return { ...asLetter, kind: 'letter' };
  return asDocument.ok ? { ...asDocument, kind: 'cv' } : asDocument;
}

/**
 * The text of a PDF, line by line from the top of each page, for material that is sent to the
 * model and never rendered: any layout is accepted, only a text layer is needed.
 */
export async function readPdfText(
  data: Uint8Array,
  pdfjs: PdfJs,
): Promise<{ ok: true; text: string; pages: number } | { ok: false; reason: string }> {
  const result = await guarded(data, async () => {
    const pages = await extractPages(data, pdfjs);
    const text = pages
      .map((page) => pageLines(page.items).join('\n'))
      .filter((page) => page !== '')
      .join('\n\n');
    if (text.trim() === '') throw new UnsupportedLayoutError(NO_TEXT);
    return { document: text, pages: pages.length };
  });
  return result.ok ? { ok: true, text: result.document, pages: result.pages } : result;
}

const NO_TEXT = 'The PDF has no text layer. Scanned documents are not supported.';

/** Items on one baseline make a line; a gap wider than a fifth of the font size is a space. */
function pageLines(items: RawItem[]): string[] {
  const lines: RawItem[][] = [];
  for (const item of [...items].sort((a, b) => b.y - a.y || a.x - b.x)) {
    const line = lines.at(-1);
    if (line !== undefined && Math.abs(line[0]!.y - item.y) <= item.size * 0.3) line.push(item);
    else lines.push([item]);
  }
  return lines
    .map((line) =>
      line
        .sort((a, b) => a.x - b.x)
        .reduce((text, item, index) => {
          const previous = line[index - 1];
          const gap = previous === undefined ? 0 : item.x - (previous.x + previous.width);
          return text + (index > 0 && gap > item.size * 0.2 ? ' ' : '') + item.text;
        }, '')
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .filter((line) => line !== '');
}

/** A PDF read as a document or a letter, as `importPdf` gives it. */
export type ImportedPdf =
  | { ok: true; kind: 'cv'; document: LibraryDocument; pages: number }
  | { ok: true; kind: 'letter'; document: LibraryLetter; pages: number };

async function importAs(
  data: Uint8Array,
  fileName: string,
  kind: 'cv' | 'letter',
  pdfjs: PdfJs,
  fonts: Fonts,
): Promise<ImportedPdf | { ok: false; reason: string }> {
  if (kind === 'cv') {
    const read = await importDocument(data, fileName, pdfjs, fonts);
    return read.ok ? { ...read, kind } : read;
  }
  const read = await importLetter(data, fileName, pdfjs, fonts);
  return read.ok ? { ...read, kind } : read;
}

/**
 * Reads a PDF as the kind a place asks for, such as "Document to tailor" in a skill. When it does
 * not read as that kind but does as the other, the other reading comes with the reason, so the user
 * can add it as what it is instead of starting over.
 */
export async function importPdfAs(
  data: Uint8Array,
  fileName: string,
  kind: 'cv' | 'letter',
  pdfjs: PdfJs,
  fonts: Fonts,
): Promise<ImportedPdf | { ok: false; reason: string; other: ImportedPdf | null }> {
  const asked = await importAs(data, fileName, kind, pdfjs, fonts);
  if (asked.ok) return asked;
  const other = await importAs(data, fileName, kind === 'cv' ? 'letter' : 'cv', pdfjs, fonts);
  return { ok: false, reason: asked.reason, other: other.ok ? other : null };
}
