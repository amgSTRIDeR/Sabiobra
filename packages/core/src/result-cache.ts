/**
 * Keeps the latest results of one pipeline stage in memory, keyed by a fingerprint of the
 * stage's inputs, so an unchanged page is not analysed twice. Failures are never kept.
 */
export class ResultCache<T> {
  private readonly entries = new Map<string, T>();

  constructor(private readonly capacity: number) {
    if (!Number.isInteger(capacity) || capacity < 1) throw new RangeError(`Invalid cache capacity: ${capacity}`);
  }

  peek(key: string): T | undefined {
    return this.entries.get(key);
  }

  async getOrCompute(key: string, compute: () => Promise<T>): Promise<{ value: T; reused: boolean }> {
    if (this.entries.has(key)) {
      const value = this.entries.get(key) as T;
      // Map keeps insertion order: re-inserting marks the entry as most recently used.
      this.entries.delete(key);
      this.entries.set(key, value);
      return { value, reused: true };
    }
    const value = await compute();
    this.entries.set(key, value);
    if (this.entries.size > this.capacity) {
      const oldest = this.entries.keys().next().value as string;
      this.entries.delete(oldest);
    }
    return { value, reused: false };
  }
}
