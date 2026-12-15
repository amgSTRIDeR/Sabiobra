import { describe, expect, it } from 'vitest';
import { cvDocumentSchema, documentStyleSchema, plainText } from './cv-document';

const document = {
  version: 1,
  header: {
    name: 'Jordan Rivera',
    lines: [
      [{ text: 'Backend Engineer (Go)', bold: true }],
      [{ text: 'Lisbon, Portugal · Remote' }],
      [
        { text: 'jordan@example.com', link: 'mailto:jordan@example.com' },
        { text: ' · ' },
        { text: 'github.com/jrivera', link: 'https://github.com/jrivera' },
      ],
    ],
  },
  sections: [
    { heading: 'SUMMARY', blocks: [{ kind: 'paragraph', runs: [{ text: 'Backend engineer with 5+ years of Go.' }] }] },
    {
      heading: 'PROFESSIONAL EXPERIENCE',
      blocks: [
        {
          kind: 'entry',
          title: [{ text: 'Software Engineer | Example Corp', bold: true }],
          dates: [{ text: 'Jan 2021 - Present', bold: true }],
        },
        { kind: 'bullet', runs: [{ text: 'Built payment APIs in Go.' }] },
      ],
    },
  ],
};

const style = {
  version: 1,
  page: { width: 612, height: 792 },
  margins: { top: 44, right: 36, bottom: 36, left: 36 },
  colors: { text: '#111111', link: '#1a56a6', rule: '#555555' },
  name: { size: 21, align: 'center' },
  headerLines: {
    align: 'center',
    lines: [
      { size: 11, gap: 16.5 },
      { size: 9.6, gap: 13.5 },
      { size: 9.6, gap: 12 },
    ],
  },
  afterHeader: 16.5,
  heading: { size: 10.6, gapBefore: 17, gapAfter: 15, rule: { offset: 3, thickness: 0.75 } },
  body: { size: 9.8, lineGap: 12 },
  blockGap: 12,
  entryGap: 13,
  bullet: { markerOffset: 6, markerRadius: 1.2, textOffset: 14 },
  link: { underline: true },
};

describe('cvDocumentSchema', () => {
  it('accepts a document with header, entries, bullets and links', () => {
    expect(cvDocumentSchema.parse(document)).toEqual(document);
  });

  it.each([
    ['a section without a heading', { ...document, sections: [{ heading: ' ', blocks: [] }] }],
    ['an empty run', { ...document, sections: [{ heading: 'X', blocks: [{ kind: 'bullet', runs: [{ text: '' }] }] }] }],
    ['an unknown block kind', { ...document, sections: [{ heading: 'X', blocks: [{ kind: 'table', runs: [] }] }] }],
    ['a script link', { ...document, header: { name: 'A', lines: [[{ text: 'x', link: 'javascript:alert(1)' }]] } }],
    ['an extra field', { ...document, html: '<b>x</b>' }],
  ])('rejects %s', (_case, input) => {
    expect(cvDocumentSchema.safeParse(input).success).toBe(false);
  });
});

describe('documentStyleSchema', () => {
  it('accepts a measured style', () => {
    expect(documentStyleSchema.parse(style)).toEqual(style);
  });

  it.each([
    ['a colour that is not hex', { ...style, colors: { ...style.colors, link: 'blue' } }],
    [
      'margins wider than the page',
      { ...style, margins: { top: 36, right: 200, bottom: 36, left: 200 }, page: { width: 300, height: 792 } },
    ],
    ['a zero font size', { ...style, body: { size: 0, lineGap: 12 } }],
  ])('rejects %s', (_case, input) => {
    expect(documentStyleSchema.safeParse(input).success).toBe(false);
  });
});

describe('plainText', () => {
  it('joins the runs of a line', () => {
    expect(plainText(document.header.lines[2]!)).toBe('jordan@example.com · github.com/jrivera');
  });
});
