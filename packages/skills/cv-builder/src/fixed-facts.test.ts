import type { CvDocument } from '@sabiobra/contracts';
import { describe, expect, it } from 'vitest';
import { applyCvPatch } from './cv-patch';
import { fixedFactViolations } from './fixed-facts';

/** A synthetic CV: no real person (PROJECT.md §14.4). */
const base: CvDocument = {
  version: 1,
  header: {
    name: 'Jordan Rivera',
    lines: [[{ text: 'Backend Engineer (Go)', bold: true }], [{ text: 'jordan@example.com', link: 'mailto:jordan@example.com' }]],
  },
  sections: [
    { heading: 'SUMMARY', blocks: [{ kind: 'paragraph', runs: [{ text: 'Backend engineer with 5+ years of Go.' }] }] },
    {
      heading: 'PROFESSIONAL EXPERIENCE',
      blocks: [
        { kind: 'entry', title: [{ text: 'Senior Engineer | Example Corp', bold: true }], dates: [{ text: '2021 - Present' }] },
        { kind: 'bullet', runs: [{ text: 'Built payment APIs.' }] },
      ],
    },
    { heading: 'EDUCATION', blocks: [{ kind: 'paragraph', runs: [{ text: 'BSc, Example University' }] }] },
  ],
};

const edit = (change: (document: CvDocument) => void) => {
  const document = structuredClone(base);
  change(document);
  return document;
};

describe('fixedFactViolations', () => {
  it('accepts what the patch may change: the headline, paragraphs and bullets', () => {
    const tailored = applyCvPatch(base, [
      { op: 'replace', id: 'headline', text: 'Senior Backend Engineer' },
      { op: 'replace', id: 'b1', text: 'Backend engineer with Kafka.' },
      { op: 'insert', after: 'e1', kind: 'bullet', text: 'Led the Kafka migration.' },
    ]);

    expect(fixedFactViolations(base, tailored)).toEqual([]);
  });

  it('reports a changed employer, title or date', () => {
    const tailored = edit((document) => {
      document.sections[1]!.blocks[0] = {
        kind: 'entry',
        title: [{ text: 'Staff Engineer | Example Corp', bold: true }],
        dates: [{ text: '2019 - Present' }],
      };
    });

    expect(fixedFactViolations(base, tailored)).toEqual(['PROFESSIONAL EXPERIENCE: the entries differ from the base CV.']);
  });

  it('reports a changed fixed section', () => {
    const tailored = edit((document) => {
      document.sections[2]!.blocks[0] = { kind: 'paragraph', runs: [{ text: 'MSc, Example University' }] };
    });

    expect(fixedFactViolations(base, tailored)).toEqual(['EDUCATION: this section is fixed and differs from the base CV.']);
  });

  it('reports changed sections, name and contact lines', () => {
    const tailored = edit((document) => {
      document.header.name = 'Jordan R.';
      document.header.lines[1] = [{ text: 'other@example.com' }];
      document.sections.pop();
    });

    expect(fixedFactViolations(base, tailored)).toEqual([
      'The name differs from the base CV.',
      'The contact lines differ from the base CV.',
      'The sections differ from the base CV.',
    ]);
  });
});
