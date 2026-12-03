import { describe, expect, it } from 'vitest';
import { pageCaptureSchema } from './page-capture';

const valid = {
  url: 'https://jobs.example.com/123',
  title: 'Backend Engineer',
  language: 'en',
  blocks: [{ id: 'b1', kind: 'heading', text: 'Backend Engineer' }],
  truncated: false,
  selectedBlockIds: [],
};

describe('pageCaptureSchema', () => {
  it('accepts a well-formed capture', () => {
    expect(pageCaptureSchema.parse(valid)).toEqual(valid);
  });

  it('accepts a null language', () => {
    expect(pageCaptureSchema.parse({ ...valid, language: null }).language).toBeNull();
  });

  it('accepts selected block ids that refer to captured blocks', () => {
    expect(pageCaptureSchema.parse({ ...valid, selectedBlockIds: ['b1'] }).selectedBlockIds).toEqual(['b1']);
  });

  it.each([
    ['a non-object', 'capture'],
    ['undefined (script produced no result)', undefined],
    ['a missing field', { ...valid, truncated: undefined }],
    ['an unknown block kind', { ...valid, blocks: [{ id: 'b1', kind: 'image', text: 'x' }] }],
    ['an empty block text', { ...valid, blocks: [{ id: 'b1', kind: 'text', text: '' }] }],
    ['a malformed block id', { ...valid, blocks: [{ id: 'x1', kind: 'text', text: 'x' }] }],
    ['an extra field', { ...valid, html: '<p>raw</p>' }],
    ['missing selected block ids', { ...valid, selectedBlockIds: undefined }],
    ['a selected id without a captured block', { ...valid, selectedBlockIds: ['b2'] }],
  ])('rejects %s', (_case, input) => {
    expect(pageCaptureSchema.safeParse(input).success).toBe(false);
  });
});
