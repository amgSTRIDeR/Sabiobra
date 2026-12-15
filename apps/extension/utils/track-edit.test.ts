import { describe, expect, it } from 'vitest';
import { EMPTY_DOCUMENT_LIBRARY, type LibraryDocument } from '@sabiobra/contracts';
import { addTrack, removeTrack, renameTrack, TrackEditError, updateTrack } from './track-edit';

const cv: LibraryDocument = {
  fileName: 'Jordan_Rivera_CV.pdf',
  document: { version: 1, header: { name: 'Jordan Rivera', lines: [] }, sections: [] },
  style: {
    version: 1,
    page: { width: 612, height: 792 },
    margins: { top: 44, right: 36, bottom: 36, left: 36 },
    colors: { text: '#111111', link: '#1a56a6', rule: '#555555' },
    name: { size: 21, align: 'center' },
    headerLines: { align: 'center', lines: [] },
    afterHeader: 16.5,
    heading: { size: 10.6, gapBefore: 17, gapAfter: 15, rule: null },
    body: { size: 9.8, lineGap: 12 },
    blockGap: 12,
    entryGap: 13,
    bullet: { markerOffset: 6, markerRadius: 1.2, textOffset: 14 },
    link: { underline: true },
  },
};

describe('track editing', () => {
  it('adds an empty track with a new ID and a trimmed name', () => {
    const library = addTrack(EMPTY_DOCUMENT_LIBRARY, '  Backend Engineer  ');

    expect(library.tracks).toEqual([
      { id: expect.any(String), name: 'Backend Engineer', instructions: '', cv: null, letter: null },
    ]);
    expect(EMPTY_DOCUMENT_LIBRARY.tracks).toEqual([]);
  });

  it('refuses an empty name and a name that is already used, in any case', () => {
    const library = addTrack(EMPTY_DOCUMENT_LIBRARY, 'Backend Engineer');

    expect(() => addTrack(library, '   ')).toThrow(TrackEditError);
    expect(() => addTrack(library, 'backend engineer')).toThrow('A track named "backend engineer" already exists.');
  });

  it('renames a track, keeping its own name allowed in another case', () => {
    let library = addTrack(addTrack(EMPTY_DOCUMENT_LIBRARY, 'Backend'), 'Frontend');
    const [backend] = library.tracks;

    library = renameTrack(library, backend!.id, 'BACKEND');

    expect(library.tracks.map((track) => track.name)).toEqual(['BACKEND', 'Frontend']);
    expect(() => renameTrack(library, backend!.id, 'frontend')).toThrow(TrackEditError);
  });

  it('attaches a CV and instructions to one track only', () => {
    const library = addTrack(addTrack(EMPTY_DOCUMENT_LIBRARY, 'Backend'), 'Frontend');
    const [backend, frontend] = library.tracks;

    const updated = updateTrack(library, backend!.id, { cv, instructions: 'Lead with APIs.' });

    expect(updated.tracks).toEqual([{ ...backend, cv, instructions: 'Lead with APIs.' }, frontend]);
  });

  it('removes a track', () => {
    const library = addTrack(addTrack(EMPTY_DOCUMENT_LIBRARY, 'Backend'), 'Frontend');

    expect(removeTrack(library, library.tracks[0]!.id).tracks.map((track) => track.name)).toEqual(['Frontend']);
  });

  it('refuses a 21st track', () => {
    let library = EMPTY_DOCUMENT_LIBRARY;
    for (let index = 0; index < 20; index++) library = addTrack(library, `Track ${index}`);

    expect(() => addTrack(library, 'One more')).toThrow('At most 20 tracks.');
  });
});
