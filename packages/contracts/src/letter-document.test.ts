import { describe, expect, it } from 'vitest';
import { letterDocumentSchema, letterStyleSchema } from './letter-document';

const letter = {
  version: 1,
  header: {
    name: 'Jordan Rivera',
    lines: [[{ text: 'Backend Engineer (Go)', bold: true }], [{ text: 'jordan@example.com', link: 'mailto:jordan@example.com' }]],
  },
  paragraphs: [
    [[{ text: 'Hello,' }]],
    [[{ text: 'I build payment APIs in Go and would like to join your platform team.' }]],
    [[{ text: 'Best regards,' }], [{ text: 'Jordan Rivera' }]],
  ],
};

const style = {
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
    ],
  },
  headerRule: { offset: 9.75, thickness: 0.75 },
  afterHeader: 37.5,
  body: { size: 11, lineGap: 15.4 },
  paragraphGap: 23.6,
  link: { underline: true },
};

describe('letterDocumentSchema', () => {
  it('accepts paragraphs made of lines with hard breaks', () => {
    expect(letterDocumentSchema.parse(letter)).toEqual(letter);
  });

  it('rejects a letter without paragraphs and an empty paragraph', () => {
    expect(letterDocumentSchema.safeParse({ ...letter, paragraphs: [] }).success).toBe(false);
    expect(letterDocumentSchema.safeParse({ ...letter, paragraphs: [[]] }).success).toBe(false);
  });

  it('rejects links other than http, https, mailto and tel', () => {
    const scripted = { ...letter, paragraphs: [[[{ text: 'Portfolio', link: 'javascript:alert(1)' }]]] };

    expect(letterDocumentSchema.safeParse(scripted).success).toBe(false);
  });
});

describe('letterStyleSchema', () => {
  it('accepts a style with and without a header rule', () => {
    expect(letterStyleSchema.parse(style)).toEqual(style);
    expect(letterStyleSchema.parse({ ...style, headerRule: null })).toEqual({ ...style, headerRule: null });
  });

  it('rejects margins that leave no room for text', () => {
    expect(letterStyleSchema.safeParse({ ...style, margins: { ...style.margins, left: 300, right: 312 } }).success).toBe(false);
  });
});
