import { describe, expect, it } from 'vitest';
import type { LibraryFile } from '@sabiobra/contracts';
import { libraryFileText } from './library-text';

const id = '7b0c7c1e-1b1a-4c55-9d5e-3f1f5f6c8a01';
const header = { name: 'Alex Example', lines: [[{ text: 'QA Lead · Lisbon' }]] };

describe('libraryFileText', () => {
  it('writes a CV as plain lines: header, then each section with its entries, paragraphs and bullets', () => {
    const file: LibraryFile = {
      id,
      kind: 'cv',
      fileName: 'cv.pdf',
      style: {} as never,
      document: {
        version: 1,
        header,
        sections: [
          {
            heading: 'Experience',
            blocks: [
              {
                kind: 'entry',
                title: [{ text: 'QA Lead | ', bold: true }, { text: 'Example Shop' }],
                dates: [{ text: '2019–2024' }],
              },
              { kind: 'bullet', runs: [{ text: 'Led a team of 5' }] },
              { kind: 'paragraph', runs: [{ text: 'Testing ' }, { text: 'site', link: 'https://example.com' }] },
            ],
          },
        ],
      },
    };
    expect(libraryFileText(file)).toBe(
      'Alex Example\nQA Lead · Lisbon\n\nExperience\nQA Lead | Example Shop · 2019–2024\n- Led a team of 5\nTesting site',
    );
  });

  it('writes a letter as its paragraphs and a text file as it is', () => {
    const letter: LibraryFile = {
      id,
      kind: 'letter',
      fileName: 'letter.pdf',
      style: {} as never,
      document: { version: 1, header, paragraphs: [[[{ text: 'Dear team,' }]], [[{ text: 'I led QA.' }], [{ text: 'Best,' }]]] },
    };
    expect(libraryFileText(letter)).toBe('Alex Example\nQA Lead · Lisbon\n\nDear team,\n\nI led QA.\nBest,');
    expect(libraryFileText({ id, kind: 'text', fileName: 'notes.md', text: 'Lives in Lisbon' })).toBe('Lives in Lisbon');
  });
});
