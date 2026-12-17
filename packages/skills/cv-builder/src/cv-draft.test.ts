import type { CvDocument } from '@sabiobra/contracts';
import { describe, expect, it } from 'vitest';
import { type CvDraft, deleteLine, draftFactNotes, editLine, insertLine, restoreOriginal, startDraft } from './cv-draft';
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

/** The tailoring: the headline and b2 replaced, a bullet added after b2. */
const operations: CvOperation[] = [
  { op: 'replace', id: 'headline', text: 'Senior Backend Engineer' },
  { op: 'replace', id: 'b2', text: 'Built Go payment APIs.' },
  { op: 'insert', after: 'b2', kind: 'bullet', text: 'Led the Kafka migration.' },
];
const draft = startDraft(applyCvPatch(base, operations), cvChanges(base, operations));
const at = (section: number, block: number) => ({ type: 'block', section, block }) as const;
const header = (line: number) => ({ type: 'header', line }) as const;

function edited(result: ReturnType<typeof editLine>): CvDraft {
  if (!result.ok) throw new Error(result.message);
  return result.draft;
}

describe('startDraft', () => {
  it('marks the headline the tailoring replaced, and nothing else of the header', () => {
    expect(draft.lines).toEqual([{ kind: 'changed', original: base.header.lines[0] }, null]);
    expect(draft.name).toBeNull();
    expect(draft.headings).toEqual([null, null]);
  });
});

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

  it('edits any header line and keeps the base one to go back to', () => {
    let next = edited(editLine(draft, header(0), '**Staff Backend Engineer**'));
    next = edited(editLine(next, header(1), '[jordan@example.org](mailto:jordan@example.org)'));

    expect(next.document.header.lines).toEqual([
      [{ text: 'Staff Backend Engineer', bold: true }],
      [{ text: 'jordan@example.org', link: 'mailto:jordan@example.org' }],
    ]);
    expect(next.lines).toEqual([
      { kind: 'edited', original: base.header.lines[0] },
      { kind: 'edited', original: base.header.lines[1] },
    ]);
  });

  it('edits the name and a section heading as plain text', () => {
    let next = edited(editLine(draft, { type: 'name' }, '  Jordan  A. Rivera '));
    next = edited(editLine(next, { type: 'heading', section: 1 }, 'EXPERIENCE'));

    expect(next.document.header.name).toBe('Jordan A. Rivera');
    expect(next.document.sections[1]!.heading).toBe('EXPERIENCE');
    expect(next.name).toBe('Jordan Rivera');
    expect(next.headings).toEqual([null, 'PROFESSIONAL EXPERIENCE']);
  });

  it('says what is wrong with the text and leaves the draft as it was', () => {
    expect(editLine(draft, at(1, 1), 'Built **Go')).toEqual({ ok: false, message: 'A ** has no closing **.' });
    expect(editLine(draft, at(1, 0), { title: '', dates: '2021' })).toEqual({
      ok: false,
      message: 'The line is empty. Use Delete to remove it.',
    });
    expect(editLine(draft, { type: 'name' }, ' ')).toEqual({ ok: false, message: 'The name cannot be empty.' });
    expect(editLine(draft, { type: 'heading', section: 0 }, '')).toEqual({ ok: false, message: 'The heading cannot be empty.' });
  });

  it('never changes the draft it is given', () => {
    const before = structuredClone(draft);

    edited(editLine(draft, at(1, 1), 'Something else.'));
    edited(editLine(draft, header(0), 'Other'));
    edited(editLine(draft, { type: 'name' }, 'Other'));
    deleteLine(draft, header(1));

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
  });

  it('adds the first line of a section under its heading, of the kind of the line that comes first', () => {
    let next = edited(insertLine(draft, { type: 'heading', section: 1 }, 'Payments team lead.'));
    const emptied = deleteLine(next, at(0, 0));
    next = edited(insertLine(emptied, { type: 'heading', section: 0 }, 'Go engineer.'));

    expect(next.document.sections[1]!.blocks[0]).toEqual({ kind: 'entry', title: [{ text: 'Payments team lead.' }], dates: [] });
    expect(next.document.sections[0]!.blocks).toEqual([{ kind: 'paragraph', runs: [{ text: 'Go engineer.' }] }]);
  });

  it('adds a header line, up to six', () => {
    let next = edited(insertLine(draft, header(1), 'Lisbon, Portugal'));
    expect(next.document.header.lines[2]).toEqual([{ text: 'Lisbon, Portugal' }]);
    expect(next.lines[2]).toEqual({ kind: 'edited', original: null });

    for (let count = 3; count < 6; count += 1) next = edited(insertLine(next, header(count - 1), `Line ${count}`));
    expect(insertLine(next, header(5), 'One too many')).toEqual({ ok: false, message: 'The header holds up to 6 lines.' });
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

  it('deletes an entry and a header line', () => {
    let next = deleteLine(draft, at(1, 0));
    next = deleteLine(next, header(1));

    expect(next.document.sections[1]!.blocks[0]!.kind).toBe('bullet');
    expect(next.document.header.lines).toHaveLength(1);
    expect(next.lines).toHaveLength(1);
    expect(next.changes.removed).toBe(2);
  });
});

describe('restoreOriginal', () => {
  it('puts back the base line and drops its mark', () => {
    const next = restoreOriginal(draft, at(1, 1));

    expect(next.document.sections[1]!.blocks[1]).toEqual(base.sections[1]!.blocks[1]);
    expect(next.changes.blocks[1]![1]).toBeNull();
  });

  it('puts back the base header line, name and heading', () => {
    let changed = edited(editLine(draft, { type: 'name' }, 'Other'));
    changed = edited(editLine(changed, { type: 'heading', section: 0 }, 'PROFILE'));

    let next = restoreOriginal(changed, header(0));
    next = restoreOriginal(next, { type: 'name' });
    next = restoreOriginal(next, { type: 'heading', section: 0 });

    expect(next.document.header).toEqual(base.header);
    expect(next.document.sections[0]!.heading).toBe('SUMMARY');
    expect([next.lines[0], next.name, next.headings[0]]).toEqual([null, null, null]);
  });
});

describe('draftFactNotes', () => {
  it('blocks on facts the tailoring changed only while they stay changed; the user’s own changes are notes', () => {
    const changedByModel = { ...draft.document, header: { ...draft.document.header, name: 'J. Rivera' } };
    const modelViolations = fixedFactViolations(base, changedByModel);
    const fixed = edited(
      editLine({ ...draft, document: changedByModel }, at(1, 0), {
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
