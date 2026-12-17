import type { CvDocument } from '@sabiobra/contracts';
import { describe, expect, it } from 'vitest';
import { deleteLine, draftFactNotes, editLine, insertLine, restoreOriginal, type CvDraft } from './cv-draft';
import { applyCvPatch, cvChanges, type CvOperation } from './cv-patch';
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
        { kind: 'bullet', runs: [{ text: 'Ran on-call.' }] },
      ],
    },
  ],
};

/** The tailoring: b2 replaced, a bullet added after it. */
const operations: CvOperation[] = [
  { op: 'replace', id: 'b2', text: 'Built Go payment APIs.' },
  { op: 'insert', after: 'b2', kind: 'bullet', text: 'Led the Kafka migration.' },
];
const draft: CvDraft = { document: applyCvPatch(base, operations), changes: cvChanges(base, operations) };
const at = (section: number, block: number) => ({ type: 'block', section, block }) as const;

function edited(result: ReturnType<typeof editLine>): CvDraft {
  if (!result.ok) throw new Error(result.message);
  return result.draft;
}

describe('editLine', () => {
  it('replaces the text of a base line and marks it as edited, with the base line to go back to', () => {
    const next = edited(editLine(draft, at(1, 3), 'Ran **on-call** for payments.'));

    expect(next.document.sections[1]!.blocks[3]).toEqual({
      kind: 'bullet',
      runs: [{ text: 'Ran ' }, { text: 'on-call', bold: true }, { text: ' for payments.' }],
    });
    expect(next.changes.blocks[1]![3]).toEqual({ kind: 'edited', original: base.sections[1]!.blocks[2] });
  });

  it('keeps the base line of a line the tailoring changed, and none for a line it added', () => {
    let next = edited(editLine(draft, at(1, 1), 'Built Go and Kafka payment APIs.'));
    next = edited(editLine(next, at(1, 2), 'Led the Kafka migration of billing.'));

    expect(next.changes.blocks[1]![1]).toEqual({ kind: 'edited', original: base.sections[1]!.blocks[1] });
    expect(next.changes.blocks[1]![2]).toEqual({ kind: 'edited', original: null });
  });

  it('drops the mark when the text is back to the base line', () => {
    const next = edited(editLine(draft, at(1, 1), 'Built payment APIs.'));

    expect(next.changes.blocks[1]![1]).toBeNull();
  });

  it('edits the title and dates of an entry', () => {
    const next = edited(editLine(draft, at(1, 0), { title: '**Staff Engineer | Example Corp**', dates: ' ' }));

    expect(next.document.sections[1]!.blocks[0]).toEqual({
      kind: 'entry',
      title: [{ text: 'Staff Engineer | Example Corp', bold: true }],
      dates: [],
    });
    expect(next.changes.blocks[1]![0]).toEqual({ kind: 'edited', original: base.sections[1]!.blocks[0] });
  });

  it('edits the headline and marks it with the base headline', () => {
    const next = edited(editLine(draft, { type: 'headline' }, '**Senior Backend Engineer**'));

    expect(next.document.header.lines[0]).toEqual([{ text: 'Senior Backend Engineer', bold: true }]);
    expect(next.changes.headline).toEqual({ kind: 'edited', original: base.header.lines[0] });
  });

  it('says what is wrong with the text and leaves the draft as it was', () => {
    expect(editLine(draft, at(1, 1), 'Built **Go')).toEqual({ ok: false, message: 'A ** has no closing **.' });
    expect(editLine(draft, at(1, 0), { title: '', dates: '2021' })).toEqual({
      ok: false,
      message: 'The line is empty. Use Delete to remove it.',
    });
  });

  it('never changes the draft it is given', () => {
    const before = structuredClone(draft);

    edited(editLine(draft, at(1, 1), 'Something else.'));
    edited(editLine(draft, { type: 'headline' }, 'Other'));

    expect(draft).toEqual(before);
  });
});

describe('insertLine', () => {
  it('adds a bullet after an entry or a bullet, and a paragraph after a paragraph, marked as edited', () => {
    let next = edited(insertLine(draft, at(1, 0), 'Designed the ledger.'));
    next = edited(insertLine(next, at(0, 0), 'Open to remote work.'));

    expect(next.document.sections[1]!.blocks[1]).toEqual({ kind: 'bullet', runs: [{ text: 'Designed the ledger.' }] });
    expect(next.document.sections[0]!.blocks[1]).toEqual({ kind: 'paragraph', runs: [{ text: 'Open to remote work.' }] });
    expect(next.changes.blocks[1]).toEqual([null, { kind: 'edited', original: null }, ...draft.changes.blocks[1]!.slice(1)]);
    expect(next.changes.blocks.map((blocks) => blocks.length)).toEqual(
      next.document.sections.map((section) => section.blocks.length),
    );
  });

  it('says what is wrong with the text', () => {
    expect(insertLine(draft, at(1, 0), '  ')).toEqual({ ok: false, message: 'The line is empty. Use Delete to remove it.' });
  });
});

describe('deleteLine', () => {
  it('counts a deleted base line as removed, but not a line that was not in the base', () => {
    let next = deleteLine(draft, at(1, 2));
    expect(next.changes.removed).toBe(0);

    next = deleteLine(next, at(1, 2));
    expect(next.changes.removed).toBe(1);
    expect(next.document.sections[1]!.blocks).toHaveLength(2);
    expect(next.changes.blocks[1]).toHaveLength(2);
  });
});

describe('restoreOriginal', () => {
  it('puts back the base line and drops its mark', () => {
    const next = restoreOriginal(draft, at(1, 1));

    expect(next.document.sections[1]!.blocks[1]).toEqual(base.sections[1]!.blocks[1]);
    expect(next.changes.blocks[1]![1]).toBeNull();
  });

  it('puts back the base headline', () => {
    const changed = edited(editLine(draft, { type: 'headline' }, 'Other'));

    const next = restoreOriginal(changed, { type: 'headline' });

    expect(next.document.header.lines[0]).toEqual(base.header.lines[0]);
    expect(next.changes.headline).toBeNull();
  });
});

describe('draftFactNotes', () => {
  it('blocks on facts the tailoring changed only while they stay changed; the user’s own changes are notes', () => {
    const changedByModel = { ...draft.document, header: { ...draft.document.header, name: 'J. Rivera' } };
    const modelViolations = fixedFactViolations(base, changedByModel);
    const fixed = edited(
      editLine({ document: changedByModel, changes: draft.changes }, at(1, 0), {
        title: 'Staff Engineer | Example Corp',
        dates: '2021 - Present',
      }),
    );
    const restored = { ...fixed.document, header: { ...fixed.document.header, name: 'Jordan Rivera' } };

    expect(draftFactNotes(base, modelViolations, fixed.document)).toEqual({
      blocking: ['The name differs from the base CV.'],
      yours: ['PROFESSIONAL EXPERIENCE: the entries differ from the base CV.'],
    });
    expect(draftFactNotes(base, modelViolations, restored)).toEqual({
      blocking: [],
      yours: ['PROFESSIONAL EXPERIENCE: the entries differ from the base CV.'],
    });
  });
});
