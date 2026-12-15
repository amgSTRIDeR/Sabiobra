import type { LetterDocument, LetterStyle } from '@sabiobra/contracts';
import { SAMPLE_CV } from './sample.test-data';

/** A synthetic cover letter for the synthetic CV: no real person (PROJECT.md §14.4). */
export const SAMPLE_LETTER: LetterDocument = {
  version: 1,
  header: SAMPLE_CV.header,
  paragraphs: [
    [[{ text: 'Hello,' }]],
    [
      [
        {
          text:
            'I am a backend engineer working mainly in Go and PostgreSQL, and I would like to join your payments platform team. ' +
            'Over the last five years I built idempotent payment APIs, event-driven reconciliation and the observability around them.',
        },
      ],
    ],
    [
      [
        { text: 'At Example Payments I designed the ledger service described at ' },
        { text: 'example.com/ledger', link: 'https://example.com/ledger' },
        { text: '; it now settles several million transactions a month with p99 latency under 80 ms.' },
      ],
    ],
    [[{ text: 'I work remotely from Lisbon (UTC+0) and can start within a month.' }]],
    [[{ text: 'Best regards,' }], [{ text: 'Jordan Rivera' }]],
  ],
};

export const SAMPLE_LETTER_STYLE: LetterStyle = {
  version: 1,
  page: { width: 612, height: 792 },
  margins: { top: 62, right: 43.5, bottom: 43.5, left: 43.5 },
  colors: { text: '#111111', link: '#1a56a6', rule: '#999999' },
  name: { size: 21, align: 'center' },
  headerLines: {
    align: 'center',
    lines: [
      { size: 11, gap: 18 },
      { size: 9.6, gap: 15 },
      { size: 9.6, gap: 14.25 },
    ],
  },
  headerRule: { offset: 9.75, thickness: 0.75 },
  afterHeader: 37.5,
  body: { size: 11, lineGap: 15.5 },
  paragraphGap: 23.5,
  link: { underline: true },
};
