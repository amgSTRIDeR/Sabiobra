import type { LetterDocument } from '@sabiobra/contracts';
import { describe, expect, it } from 'vitest';
import {
  deleteLetterLine,
  editLetterLine,
  insertLetterLine,
  type LetterDraft,
  letterEditCount,
  letterLineText,
  letterText,
  restoreLetterLine,
  startLetterDraft,
} from './letter-draft';

/** Synthetic data: no real person (PROJECT.md §14.4). */
const letter: LetterDocument = {
  version: 1,
  header: {
    name: 'Jordan Rivera',
    lines: [[{ text: 'jordan@example.com', link: 'mailto:jordan@example.com' }]],
  },
  paragraphs: [
    [[{ text: 'Dear [[hiring manager name]],' }]],
    [[{ text: 'I ran PostgreSQL migrations.' }]],
    [[{ text: 'Best regards,' }], [{ text: 'Jordan Rivera' }]],
  ],
};

function applied(result: { ok: true; draft: LetterDraft } | { ok: false; message: string }): LetterDraft {
  if (!result.ok) throw new Error(result.message);
  return result.draft;
}

describe('LetterDraft', () => {
  const draft = startLetterDraft(letter);

  it('starts with nothing edited', () => {
    expect(draft).toEqual({ document: letter, name: null, lines: [null], paragraphs: [null, null, null], removed: 0 });
    expect(letterEditCount(draft)).toBe(0);
  });

  it('gives a paragraph as its lines in markup, one per text line, and the body as plain text for copying', () => {
    expect(letterLineText(draft, { type: 'paragraph', paragraph: 2 })).toBe('Best regards,\nJordan Rivera');
    expect(letterLineText(draft, { type: 'header', line: 0 })).toBe('[jordan@example.com](mailto:jordan@example.com)');
    expect(letterText(letter)).toBe(
      'Dear [[hiring manager name]],\n\nI ran PostgreSQL migrations.\n\nBest regards,\nJordan Rivera',
    );
  });

  it('edits a paragraph line by line, marks it, and puts back the written one', () => {
    const line = { type: 'paragraph', paragraph: 0 } as const;
    const edited = applied(editLetterLine(draft, line, 'Dear **Ms Lee**,\n\n  and team  '));
    expect(edited.document.paragraphs[0]).toEqual([
      [{ text: 'Dear ' }, { text: 'Ms Lee', bold: true }, { text: ',' }],
      [{ text: 'and team' }],
    ]);
    expect(edited.paragraphs[0]).toEqual({ original: letter.paragraphs[0] });
    expect(letterEditCount(edited)).toBe(1);
    expect(draft.document.paragraphs[0]).toEqual(letter.paragraphs[0]);
    expect(restoreLetterLine(edited, line)).toEqual(draft);
  });

  it('drops the mark of a line edited back to its first text', () => {
    const line = { type: 'paragraph', paragraph: 1 } as const;
    const edited = applied(editLetterLine(draft, line, 'Something else.'));
    expect(applied(editLetterLine(edited, line, 'I ran PostgreSQL migrations.'))).toEqual(draft);
  });

  it('edits the name and a header line, and puts them back', () => {
    const named = applied(editLetterLine(draft, { type: 'name' }, '  Jordan  Lee '));
    expect(named.document.header.name).toBe('Jordan Lee');
    expect(named.name).toBe('Jordan Rivera');
    expect(restoreLetterLine(named, { type: 'name' })).toEqual(draft);

    const header = applied(editLetterLine(draft, { type: 'header', line: 0 }, 'Berlin'));
    expect(header.document.header.lines[0]).toEqual([{ text: 'Berlin' }]);
    expect(restoreLetterLine(header, { type: 'header', line: 0 })).toEqual(draft);
  });

  it('rejects an empty paragraph or name, bad markup and more lines than a paragraph holds', () => {
    expect(editLetterLine(draft, { type: 'paragraph', paragraph: 0 }, ' \n ')).toMatchObject({ ok: false });
    expect(editLetterLine(draft, { type: 'name' }, ' ')).toMatchObject({ ok: false });
    expect(editLetterLine(draft, { type: 'paragraph', paragraph: 0 }, '[site](javascript:alert)')).toMatchObject({ ok: false });
    const tall = Array.from({ length: 21 }, () => 'Hi.').join('\n');
    expect(editLetterLine(draft, { type: 'paragraph', paragraph: 0 }, tall)).toMatchObject({ ok: false });
  });

  it('adds a paragraph or a header line after another, as an edit with no original', () => {
    const added = applied(insertLetterLine(draft, { type: 'paragraph', paragraph: 1 }, 'I can start in March.'));
    expect(added.document.paragraphs[2]).toEqual([[{ text: 'I can start in March.' }]]);
    expect(added.paragraphs).toEqual([null, null, { original: null }, null]);
    expect(letterEditCount(added)).toBe(1);

    const line = applied(insertLetterLine(draft, { type: 'header', line: 0 }, 'Berlin'));
    expect(line.document.header.lines).toHaveLength(2);
    expect(line.lines).toEqual([null, { original: null }]);
  });

  it('deletes a paragraph or a header line and counts the written ones it takes out', () => {
    const deleted = applied(deleteLetterLine(draft, { type: 'paragraph', paragraph: 1 }));
    expect(deleted.document.paragraphs).toHaveLength(2);
    expect(deleted.removed).toBe(1);

    const added = applied(insertLetterLine(draft, { type: 'paragraph', paragraph: 0 }, 'New.'));
    expect(applied(deleteLetterLine(added, { type: 'paragraph', paragraph: 1 })).removed).toBe(0);

    expect(applied(deleteLetterLine(draft, { type: 'header', line: 0 })).document.header.lines).toEqual([]);
  });

  it('keeps the last paragraph and at most six header lines', () => {
    const one = applied(
      insertLetterLine(startLetterDraft({ ...letter, paragraphs: [[[{ text: 'Hi.' }]]] }), { type: 'header', line: 0 }, 'a'),
    );
    expect(deleteLetterLine(one, { type: 'paragraph', paragraph: 0 })).toMatchObject({ ok: false });

    let full = draft;
    for (let i = 0; i < 5; i++) full = applied(insertLetterLine(full, { type: 'header', line: 0 }, `line ${i}`));
    expect(insertLetterLine(full, { type: 'header', line: 0 }, 'one more')).toMatchObject({ ok: false });
  });
});
