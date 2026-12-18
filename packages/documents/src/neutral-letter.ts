import type { LetterStyle } from '@sabiobra/contracts';

const HEADER_LINE = { size: 10, gap: 14 } as const;

/**
 * The design of a letter written without a PDF sample (PROJECT.md §10.3): A4, Liberation Sans,
 * the name left above its contact lines, a hairline under the header, a calm reading size.
 */
export const NEUTRAL_LETTER_STYLE: LetterStyle = {
  version: 1,
  page: { width: 595.28, height: 841.89 },
  margins: { top: 72, right: 64, bottom: 64, left: 64 },
  colors: { text: '#1e2024', link: '#1a4fa3', rule: '#b4b8be' },
  name: { size: 18, align: 'left' },
  headerLines: { align: 'left', lines: [{ size: 10, gap: 20 }, HEADER_LINE, HEADER_LINE, HEADER_LINE, HEADER_LINE, HEADER_LINE] },
  headerRule: { offset: 10, thickness: 0.5 },
  afterHeader: 40,
  body: { size: 11, lineGap: 16 },
  paragraphGap: 26,
  link: { underline: false },
};
