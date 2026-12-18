import { describe, expect, it } from 'vitest';
import { IMPORTANCE_MARK, nextImportance } from './criterion-importance';

describe('nextImportance', () => {
  it('steps down one level per click, then off, and wraps around (Settings → criteria, bars)', () => {
    expect(nextImportance('dealbreaker')).toBe('important');
    expect(nextImportance('important')).toBe('nice_to_have');
    expect(nextImportance('nice_to_have')).toBe('off');
    expect(nextImportance('off')).toBe('dealbreaker');
  });

  it('shows three bars for a dealbreaker, two for important, one for nice to have, none when off', () => {
    expect(IMPORTANCE_MARK.dealbreaker.bars).toBe(3);
    expect(IMPORTANCE_MARK.important.bars).toBe(2);
    expect(IMPORTANCE_MARK.nice_to_have.bars).toBe(1);
    expect(IMPORTANCE_MARK.off.bars).toBe(0);
  });
});
