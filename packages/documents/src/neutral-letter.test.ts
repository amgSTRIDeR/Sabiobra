import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { letterStyleSchema, type LetterDocument } from '@sabiobra/contracts';
import { describe, expect, it } from 'vitest';
import { TEST_FONTS } from './fonts.test-data';
import { readLetter, renderLetter } from './index';
import { SAMPLE_LETTER } from './letter-sample.test-data';
import { NEUTRAL_LETTER_STYLE } from './neutral-letter';

/** Synthetic data: no real person (PROJECT.md §14.4). */
const plain: LetterDocument = {
  version: 1,
  header: {
    name: 'Jordan Rivera',
    lines: [
      [{ text: 'Lisbon, Portugal' }],
      [
        { text: 'jordan@example.com', link: 'mailto:jordan@example.com' },
        { text: ' · ' },
        { text: '+351 900 000 000', link: 'tel:+351900000000' },
      ],
    ],
  },
  paragraphs: SAMPLE_LETTER.paragraphs,
};

describe('NEUTRAL_LETTER_STYLE', () => {
  it('is a valid letter style on A4', () => {
    expect(letterStyleSchema.parse(NEUTRAL_LETTER_STYLE)).toEqual(NEUTRAL_LETTER_STYLE);
    expect(NEUTRAL_LETTER_STYLE.page).toEqual({ width: 595.28, height: 841.89 });
  });

  it('renders a letter that reads back as the same letter', async () => {
    const pdf = await renderLetter(plain, NEUTRAL_LETTER_STYLE, TEST_FONTS);

    const { document } = await readLetter(pdf, pdfjs, TEST_FONTS);

    expect(document).toEqual(plain);
  });

  it('renders a letter with only a name in its header', async () => {
    const bare = { ...plain, header: { name: 'Jordan Rivera', lines: [] } };
    const pdf = await renderLetter(bare, NEUTRAL_LETTER_STYLE, TEST_FONTS);

    expect((await readLetter(pdf, pdfjs, TEST_FONTS)).document).toEqual(bare);
  });
});
