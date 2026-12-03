import { describe, expect, it, vi } from 'vitest';
import { ResultCache } from './result-cache';

describe('ResultCache', () => {
  it('computes on a miss and reuses the value for the same key', async () => {
    const cache = new ResultCache<string>(2);
    const compute = vi.fn().mockResolvedValue('value');

    await expect(cache.getOrCompute('a', compute)).resolves.toEqual({ value: 'value', reused: false });
    await expect(cache.getOrCompute('a', compute)).resolves.toEqual({ value: 'value', reused: true });
    expect(compute).toHaveBeenCalledTimes(1);
  });

  it('computes separately for different keys', async () => {
    const cache = new ResultCache<string>(2);

    await cache.getOrCompute('a', async () => 'A');

    await expect(cache.getOrCompute('b', async () => 'B')).resolves.toEqual({ value: 'B', reused: false });
  });

  it('never keeps a failure, so the next call tries again', async () => {
    const cache = new ResultCache<string>(2);
    const compute = vi.fn().mockRejectedValueOnce(new Error('timeout')).mockResolvedValueOnce('value');

    await expect(cache.getOrCompute('a', compute)).rejects.toThrow('timeout');
    await expect(cache.getOrCompute('a', compute)).resolves.toEqual({ value: 'value', reused: false });
  });

  it('peeks without computing', async () => {
    const cache = new ResultCache<string>(2);
    await cache.getOrCompute('a', async () => 'A');

    expect(cache.peek('a')).toBe('A');
    expect(cache.peek('b')).toBeUndefined();
  });

  it('evicts the least recently used value beyond its capacity', async () => {
    const cache = new ResultCache<string>(2);
    await cache.getOrCompute('a', async () => 'A');
    await cache.getOrCompute('b', async () => 'B');
    await cache.getOrCompute('a', async () => 'unused'); // a is now the most recently used

    await cache.getOrCompute('c', async () => 'C');

    expect([cache.peek('a'), cache.peek('b'), cache.peek('c')]).toEqual(['A', undefined, 'C']);
  });

  it.each([0, -1, 1.5])('rejects a capacity of %s', (capacity) => {
    expect(() => new ResultCache<string>(capacity)).toThrow(RangeError);
  });
});
