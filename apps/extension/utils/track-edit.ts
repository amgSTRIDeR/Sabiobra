import type { DocumentLibrary, Track } from '@sabiobra/contracts';

export const MAX_TRACKS = 20;
const MAX_NAME = 100;

/** A change the user asked for that the library does not allow; the message is shown as is. */
export class TrackEditError extends Error {}

export function addTrack(library: DocumentLibrary, name: string): DocumentLibrary {
  if (library.tracks.length >= MAX_TRACKS) throw new TrackEditError(`At most ${MAX_TRACKS} tracks.`);
  const track: Track = {
    id: crypto.randomUUID(),
    name: checkName(library, name, null),
    instructions: '',
    cv: null,
    letter: null,
  };
  return { ...library, tracks: [...library.tracks, track] };
}

export function renameTrack(library: DocumentLibrary, id: string, name: string): DocumentLibrary {
  const checked = checkName(library, name, id);
  return mapTrack(library, id, (track) => ({ ...track, name: checked }));
}

export function updateTrack(library: DocumentLibrary, id: string, change: Partial<Omit<Track, 'id' | 'name'>>): DocumentLibrary {
  return mapTrack(library, id, (track) => ({ ...track, ...change }));
}

export function removeTrack(library: DocumentLibrary, id: string): DocumentLibrary {
  return { ...library, tracks: library.tracks.filter((track) => track.id !== id) };
}

function checkName(library: DocumentLibrary, name: string, ownId: string | null): string {
  const trimmed = name.trim();
  if (trimmed === '') throw new TrackEditError('Enter a track name.');
  if (trimmed.length > MAX_NAME) throw new TrackEditError(`A track name has at most ${MAX_NAME} characters.`);
  const taken = library.tracks.some((track) => track.id !== ownId && track.name.toLowerCase() === trimmed.toLowerCase());
  if (taken) throw new TrackEditError(`A track named "${trimmed}" already exists.`);
  return trimmed;
}

function mapTrack(library: DocumentLibrary, id: string, change: (track: Track) => Track): DocumentLibrary {
  if (!library.tracks.some((track) => track.id === id)) throw new Error(`No track ${id}`);
  return { ...library, tracks: library.tracks.map((track) => (track.id === id ? change(track) : track)) };
}
