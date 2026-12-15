import { describe, expect, it } from 'vitest';
import { wrapRuns } from './text-layout';

/** Every character one unit wide. */
const measure = (text: string) => text.length;
const lines = (text: string, width: number) =>
  wrapRuns([{ text }], width, measure).map((line) => line.map((s) => s.text).join(''));

describe('wrapRuns', () => {
  it('breaks at spaces and drops them at the line end', () => {
    expect(lines('one two three', 8)).toEqual(['one two', 'three']);
  });

  it('breaks after a hyphen inside a word, like a browser', () => {
    expect(lines('building LLM-powered apps', 13)).toEqual(['building LLM-', 'powered apps']);
  });

  it('does not break at a dash between spaces', () => {
    expect(lines('Developer - Associate', 11)).toEqual(['Developer -', 'Associate']);
  });

  it('keeps a word longer than the line whole', () => {
    expect(lines('see https://example.com/long/path', 10)).toEqual(['see', 'https://example.com/long/path']);
  });

  it('keeps weight and link per segment', () => {
    const result = wrapRuns([{ text: 'Skills:', bold: true }, { text: ' Go, SQL' }], 40, measure);

    expect(result).toEqual([
      [
        { text: 'Skills:', bold: true, width: 7 },
        { text: ' Go, SQL', bold: false, width: 8 },
      ],
    ]);
  });
});
