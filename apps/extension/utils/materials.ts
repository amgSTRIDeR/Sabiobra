import type { DocumentLibrary, LibraryText, Skill } from '@sabiobra/contracts';

/** The text files a skill picked as material (ADR 0009), in its order; deleted files and PDFs are left out. */
export function skillMaterials(skill: Pick<Skill, 'fileIds'>, library: DocumentLibrary): LibraryText[] {
  return skill.fileIds.flatMap((id) => {
    const file = library.files.find((candidate) => candidate.id === id);
    return file?.kind === 'text' ? [{ fileName: file.fileName, text: file.text }] : [];
  });
}

/**
 * About me with the lines of the materials after it. Each non-empty line is one more fact about the
 * user, as a line of About me is, and it goes to the model as data in the same place.
 */
export function factsWithMaterials(aboutMe: string, materials: LibraryText[]): string {
  const lines = [aboutMe, ...materials.map((material) => material.text)]
    .flatMap((text) => text.split('\n'))
    .map((line) => line.trim())
    .filter((line) => line !== '');
  return materials.length === 0 ? aboutMe : lines.join('\n');
}
