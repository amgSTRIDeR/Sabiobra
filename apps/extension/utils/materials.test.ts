import { describe, expect, it } from 'vitest';
import { EMPTY_DOCUMENT_LIBRARY, type DocumentLibrary, type LibraryFile, type Skill } from '@sabiobra/contracts';
import { factsWithMaterials, skillMaterials } from './materials';

const text = (fileName: string, body: string): LibraryFile => ({ id: crypto.randomUUID(), kind: 'text', fileName, text: body });
const projects = text('Projects.md', 'Payments platform: settlement from 2 days to 2 hours\n\nLed a team of 4');
const notes = text('Notes.txt', 'Speaks Portuguese');
const library: DocumentLibrary = { ...EMPTY_DOCUMENT_LIBRARY, files: [projects, notes] };
const skill = (fileIds: string[]) => ({ fileIds }) as Pick<Skill, 'fileIds'>;

describe('skillMaterials', () => {
  it('takes the text files the skill picked, in its order; deleted files and PDFs are left out', () => {
    expect(skillMaterials(skill([notes.id, crypto.randomUUID(), projects.id]), library).map((m) => m.fileName)).toEqual([
      'Notes.txt',
      'Projects.md',
    ]);
  });
});

describe('factsWithMaterials', () => {
  it('adds the lines of the materials after About me, as more facts about the user', () => {
    const materials = skillMaterials(skill([projects.id]), library);

    expect(factsWithMaterials('5 years of Go\n', materials)).toBe(
      '5 years of Go\nPayments platform: settlement from 2 days to 2 hours\nLed a team of 4',
    );
  });

  it('leaves About me as it is without materials', () => {
    expect(factsWithMaterials('5 years of Go', [])).toBe('5 years of Go');
  });
});
