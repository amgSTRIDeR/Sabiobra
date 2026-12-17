import { SchemaInvalidError, type CvDocument } from '@sabiobra/contracts';
import { describe, expect, it } from 'vitest';
import { applyCvPatch, cvChanges, type CvOperation } from './cv-patch';

/** A synthetic CV: no real person (PROJECT.md §14.4). */
const cv: CvDocument = {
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
        { kind: 'entry', title: [{ text: 'Engineer | Sample Ltd', bold: true }], dates: [{ text: '2018 - 2021' }] },
        { kind: 'bullet', runs: [{ text: 'Wrote billing jobs.' }] },
      ],
    },
    { heading: 'EDUCATION', blocks: [{ kind: 'paragraph', runs: [{ text: 'BSc, Example University' }] }] },
  ],
};
// IDs in the view: headline; s1 SUMMARY, b1; s2 EXPERIENCE, e1, b2, b3, e2, b4; s3 EDUCATION (fixed).

const bullets = (document: CvDocument, section = 1) =>
  document.sections[section]!.blocks.map((block) =>
    block.kind === 'entry' ? `= ${block.title[0]!.text}` : block.runs.map((run) => run.text).join(''),
  );

describe('applyCvPatch', () => {
  it('replaces the headline and the text of a block, keeping its kind', () => {
    const result = applyCvPatch(cv, [
      { op: 'replace', id: 'headline', text: 'Senior Backend Engineer (Go, Kafka)' },
      { op: 'replace', id: 'b1', text: '**Backend engineer** with 5+ years of Go and Kafka.' },
    ]);

    expect(result.header.lines[0]).toEqual([{ text: 'Senior Backend Engineer (Go, Kafka)', bold: true }]);
    expect(result.header.lines[1]).toEqual(cv.header.lines[1]);
    expect(result.sections[0]!.blocks[0]).toEqual({
      kind: 'paragraph',
      runs: [{ text: 'Backend engineer', bold: true }, { text: ' with 5+ years of Go and Kafka.' }],
    });
  });

  it('inserts after a block or an entry, in the order given, and deletes', () => {
    const result = applyCvPatch(cv, [
      { op: 'insert', after: 'e1', kind: 'bullet', text: 'Led the Kafka migration.' },
      { op: 'insert', after: 'e1', kind: 'bullet', text: 'Cut p99 latency by ~30%.' },
      { op: 'delete', id: 'b3' },
      { op: 'insert', after: 'b4', kind: 'bullet', text: 'Automated invoices.' },
    ]);

    expect(bullets(result)).toEqual([
      '= Senior Engineer | Example Corp',
      'Led the Kafka migration.',
      'Cut p99 latency by ~30%.',
      'Built payment APIs.',
      '= Engineer | Sample Ltd',
      'Wrote billing jobs.',
      'Automated invoices.',
    ]);
  });

  it('moves a bullet within its own entry', () => {
    const result = applyCvPatch(cv, [{ op: 'move', id: 'b3', after: 'e1' }]);

    expect(bullets(result).slice(0, 3)).toEqual(['= Senior Engineer | Example Corp', 'Ran on-call.', 'Built payment APIs.']);
  });

  it('leaves the base CV unchanged', () => {
    const before = structuredClone(cv);

    applyCvPatch(cv, [
      { op: 'delete', id: 'b2' },
      { op: 'replace', id: 'b1', text: 'Changed.' },
    ]);

    expect(cv).toEqual(before);
  });

  it.each([
    ['an entry', { op: 'replace', id: 'e1', text: 'CTO | Example Corp' }],
    ['a section', { op: 'delete', id: 's2' }],
    ['a block that does not exist', { op: 'replace', id: 'b99', text: 'x' }],
    ['a block deleted before', { op: 'replace', id: 'b2', text: 'x' }, [{ op: 'delete', id: 'b2' }]],
    ['a move to another entry', { op: 'move', id: 'b4', after: 'e1' }],
    ['a move out of its section', { op: 'move', id: 'b1', after: 'e1' }],
    ['an insert into a fixed section', { op: 'insert', after: 's3', kind: 'paragraph', text: 'PhD, Example University' }],
    ['a link the CV does not have', { op: 'replace', id: 'b1', text: 'See [portfolio](https://evil.example)' }],
  ] as [string, CvOperation, CvOperation[]?][])('rejects an operation on %s', (_case, operation, before = []) => {
    expect(() => applyCvPatch(cv, [...before, operation])).toThrow(SchemaInvalidError);
  });

  it('rejects a headline replacement when the first header line is a contact line', () => {
    const noHeadline = { ...cv, header: { ...cv.header, lines: [cv.header.lines[1]!] } };

    expect(() => applyCvPatch(noHeadline, [{ op: 'replace', id: 'headline', text: 'CTO' }])).toThrow(SchemaInvalidError);
  });
});

// ADR 0007: with "Keep the facts of my CV" off, entries and fixed sections can change.
describe('applyCvPatch with open facts', () => {
  const open = { fixedFacts: false };

  it('replaces the title and dates of an entry, read back with their weight', () => {
    const result = applyCvPatch(
      cv,
      [{ op: 'replace', id: 'e1', text: '**Staff Engineer | Example Corp** | 2020 - Present' }],
      open,
    );

    expect(result.sections[1]!.blocks[0]).toEqual({
      kind: 'entry',
      title: [{ text: 'Staff Engineer | Example Corp', bold: true }],
      dates: [{ text: '2020 - Present' }],
    });
  });

  it('edits and inserts into a fixed section', () => {
    const result = applyCvPatch(
      cv,
      [
        { op: 'replace', id: 'b5', text: 'MSc, Example University' },
        { op: 'insert', after: 'b5', kind: 'paragraph', text: 'AWS Certified Developer' },
      ],
      open,
    );

    expect(bullets(result, 2)).toEqual(['MSc, Example University', 'AWS Certified Developer']);
  });

  it('still keeps entries and headings as anchors for moves and deletes', () => {
    expect(() => applyCvPatch(cv, [{ op: 'delete', id: 'e1' }], open)).toThrow(SchemaInvalidError);
    expect(() => applyCvPatch(cv, [{ op: 'replace', id: 's2', text: 'WORK' }], open)).toThrow(SchemaInvalidError);
  });

  it('marks a replaced entry with its base entry', () => {
    const changes = cvChanges(cv, [{ op: 'replace', id: 'e2', text: '**Senior Engineer | Sample Ltd** | 2018 - 2021' }], open);

    expect(changes.blocks[1]![3]).toEqual({ kind: 'changed', original: cv.sections[1]!.blocks[3] });
  });
});

describe('cvChanges', () => {
  it('marks a replaced block with its base block, and an inserted one as added', () => {
    const changes = cvChanges(cv, [
      { op: 'replace', id: 'b2', text: 'Built Go payment APIs.' },
      { op: 'insert', after: 'b2', kind: 'bullet', text: 'Led the Kafka migration.' },
    ]);

    expect(changes.blocks[1]).toEqual([
      null,
      { kind: 'changed', original: cv.sections[1]!.blocks[1] },
      { kind: 'added' },
      null,
      null,
      null,
    ]);
    expect(changes.blocks[0]).toEqual([null]);
    expect(changes.headline).toBeNull();
    expect(changes.removed).toBe(0);
  });

  it('marks an inserted block and a replaced one in the same entry', () => {
    const changes = cvChanges(cv, [
      { op: 'insert', after: 'e2', kind: 'bullet', text: 'Automated invoices.' },
      { op: 'replace', id: 'b4', text: 'Wrote Go billing jobs.' },
    ]);

    expect(changes.blocks[1]!.slice(3)).toEqual([
      null,
      { kind: 'added' },
      { kind: 'changed', original: cv.sections[1]!.blocks[4] },
    ]);
  });

  it('marks a moved block, counts deleted ones and keeps the base headline', () => {
    const changes = cvChanges(cv, [
      { op: 'move', id: 'b3', after: 'e1' },
      { op: 'delete', id: 'b4' },
      { op: 'replace', id: 'headline', text: 'Senior Backend Engineer' },
    ]);

    expect(changes.blocks[1]).toEqual([null, { kind: 'moved' }, null, null]);
    expect(changes.removed).toBe(1);
    expect(changes.headline).toEqual({ kind: 'changed', original: cv.header.lines[0] });
  });

  it('lines up with the patched CV', () => {
    const operations: CvOperation[] = [
      { op: 'insert', after: 'e1', kind: 'bullet', text: 'Led the Kafka migration.' },
      { op: 'delete', id: 'b3' },
    ];
    const document = applyCvPatch(cv, operations);

    expect(cvChanges(cv, operations).blocks.map((blocks) => blocks.length)).toEqual(
      document.sections.map((section) => section.blocks.length),
    );
  });
});
