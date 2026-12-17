import type { CvDocument } from '@sabiobra/contracts';
import { describe, expect, it } from 'vitest';
import { cvView, parseBlockText } from './cv-view';

/** A synthetic CV: no real person (PROJECT.md §14.4). */
const cv: CvDocument = {
  version: 1,
  header: {
    name: 'Jordan Rivera',
    lines: [
      [{ text: 'Backend Engineer (Go)', bold: true }],
      [{ text: 'Lisbon, Portugal · Remote' }],
      [{ text: 'jordan@example.com', link: 'mailto:jordan@example.com' }],
    ],
  },
  sections: [
    { heading: 'SUMMARY', blocks: [{ kind: 'paragraph', runs: [{ text: 'Backend engineer with 5+ years of Go.' }] }] },
    {
      heading: 'TECHNICAL SKILLS',
      blocks: [{ kind: 'paragraph', runs: [{ text: 'Languages:', bold: true }, { text: ' Go, Python' }] }],
    },
    {
      heading: 'PROFESSIONAL EXPERIENCE',
      blocks: [
        {
          kind: 'entry',
          title: [{ text: 'Software Engineer | Example Corp', bold: true }],
          dates: [{ text: 'Jan 2021 - Present', bold: true }],
        },
        {
          kind: 'bullet',
          runs: [
            { text: 'Built payment APIs, see ' },
            { text: 'example.com/api', link: 'https://example.com/api' },
            { text: '.' },
          ],
        },
      ],
    },
    { heading: 'EDUCATION', blocks: [{ kind: 'paragraph', runs: [{ text: 'BSc Computer Science, Example University, 2016' }] }] },
  ],
};

describe('cvView', () => {
  it('writes the CV as compact text: IDs for editable blocks, anchors for sections and entries, no contact lines', () => {
    expect(cvView(cv).text).toBe(
      [
        'headline: Backend Engineer (Go)',
        's1 ## SUMMARY',
        'b1 ¶ Backend engineer with 5+ years of Go.',
        's2 ## TECHNICAL SKILLS',
        'b2 ¶ **Languages:** Go, Python',
        's3 ## PROFESSIONAL EXPERIENCE',
        'e1 = **Software Engineer | Example Corp** | **Jan 2021 - Present**',
        'b3 • Built payment APIs, see [example.com/api](L1).',
        's4 ## EDUCATION (fixed)',
        '- ¶ BSc Computer Science, Example University, 2016',
      ].join('\n'),
    );
  });

  // ADR 0007: with "Keep the facts of my CV" off, the fixed sections are editable like any other.
  it('gives the fixed sections IDs and no "(fixed)" mark when the facts are open', () => {
    const { text, refs } = cvView(cv, { fixedFacts: false });

    expect(text).toContain('s4 ## EDUCATION\nb4 ¶ BSc Computer Science, Example University, 2016');
    expect(text).not.toContain('(fixed)');
    expect(refs.get('b4')).toEqual({ type: 'block', section: 3, block: 0 });
  });

  it('keeps contacts, the name and link addresses out of the text', () => {
    const { text } = cvView(cv);

    expect(text).not.toContain('Jordan Rivera');
    expect(text).not.toContain('jordan@example.com');
    expect(text).not.toContain('https://');
  });
});

describe('parseBlockText', () => {
  const { links } = cvView(cv);

  it('reads bold and links back into runs', () => {
    expect(parseBlockText('**Go:** APIs at [example.com/api](L1) daily', links)).toEqual([
      { text: 'Go:', bold: true },
      { text: ' APIs at ' },
      { text: 'example.com/api', link: 'https://example.com/api' },
      { text: ' daily' },
    ]);
  });

  it('joins lines and collapses whitespace: a block is one paragraph', () => {
    expect(parseBlockText('  Built   APIs\nin Go ', links)).toEqual([{ text: 'Built APIs in Go' }]);
  });

  it('rejects a link the base CV does not have and empty text', () => {
    expect(() => parseBlockText('see [site](L9)', links)).toThrow('L9');
    expect(() => parseBlockText('see [site](https://evil.example)', links)).toThrow();
    expect(() => parseBlockText('  ', links)).toThrow();
  });
});
