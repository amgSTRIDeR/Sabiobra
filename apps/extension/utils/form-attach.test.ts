import type { CvDocument, DocumentLibrary, DocumentStyle, FormField, FormInspection } from '@sabiobra/contracts';
import { describe, expect, it } from 'vitest';
import { attachChoices, fileWrite, isCvField, offerCv } from './form-attach';
import { type ReviewRow, reviewRows, rowsToWrites } from './form-review';

const document = { sections: [] } as unknown as CvDocument;
const style = {} as unknown as DocumentStyle;

let next = 0;
function field(overrides: Partial<FormField>): FormField {
  next += 1;
  return {
    id: `f${next}`,
    kind: 'text',
    label: 'Resume/CV',
    name: '',
    autocomplete: '',
    placeholder: '',
    required: true,
    maxLength: null,
    options: [],
    filled: null,
    unsupported: 'file',
    ...overrides,
  };
}

function rowsOf(fields: FormField[]): ReviewRow[] {
  const inspection: FormInspection = { origin: 'https://jobs.example.com', fields, truncated: false };
  return reviewRows(inspection, []);
}

const library: DocumentLibrary = {
  version: 3,
  files: [
    { id: '00000000-0000-4000-8000-00000000000a', kind: 'cv', fileName: 'Jordan Rivera CV.pdf', document, style },
    { id: '00000000-0000-4000-8000-00000000000b', kind: 'text', fileName: 'notes.txt', text: 'Notes' },
    { id: '00000000-0000-4000-8000-00000000000c', kind: 'cv', fileName: 'Jordan Rivera PM.pdf', document, style },
  ],
};

describe('attachChoices', () => {
  it('offers the CV tailored for this job first, then the CVs of the library', () => {
    const tailored = { fileName: 'Jordan Rivera CV - Northwind.pdf', document, style };

    expect(attachChoices(tailored, library).map((choice) => choice.fileName)).toEqual([
      'Jordan Rivera CV - Northwind.pdf',
      'Jordan Rivera CV.pdf',
      'Jordan Rivera PM.pdf',
    ]);
    expect(attachChoices(null, null)).toEqual([]);
  });
});

describe('isCvField', () => {
  it.each([
    ['Resume/CV', true],
    ['Upload your résumé', true],
    ['Curriculum vitae', true],
    ['CV', true],
    ['Cover letter', false],
    ['Portfolio', false],
  ])('takes %s for a CV upload: %s', (label, expected) => {
    expect(isCvField(field({ label }))).toBe(expected);
  });

  it('takes only a file input', () => {
    expect(isCvField(field({ unsupported: null, filled: false }))).toBe(false);
  });
});

describe('offerCv', () => {
  const choices = attachChoices(null, library);

  it('puts a CV upload under Check before filling with the first CV, never ticked', () => {
    const [cv, letter] = offerCv(rowsOf([field({}), field({ label: 'Cover letter' })]), choices);

    expect(cv).toMatchObject({
      group: 'check',
      value: 'Jordan Rivera CV.pdf',
      proposed: 'Jordan Rivera CV.pdf',
      selected: false,
      reason: null,
    });
    expect(letter).toMatchObject({ group: 'yours', reason: 'Attach the file yourself' });
  });

  it('leaves the upload to the user when there is no CV', () => {
    const rows = rowsOf([field({})]);
    expect(offerCv(rows, [])).toEqual(rows);
  });

  it('keeps the file out of the text writes', () => {
    const [cv] = offerCv(rowsOf([field({})]), choices);
    expect(rowsToWrites([{ ...(cv as ReviewRow), selected: true }])).toEqual([]);
  });
});

describe('fileWrite', () => {
  it('sends the PDF bytes as base64 under the chosen name', () => {
    const [cv] = offerCv(rowsOf([field({})]), attachChoices(null, library));
    const pdf = new TextEncoder().encode('%PDF-1.7 test');

    expect(fileWrite(cv as ReviewRow, pdf)).toEqual({
      fieldId: (cv as ReviewRow).field.id,
      value: 'Jordan Rivera CV.pdf',
      overwrite: false,
      file: { name: 'Jordan Rivera CV.pdf', data: btoa('%PDF-1.7 test') },
    });
  });
});
