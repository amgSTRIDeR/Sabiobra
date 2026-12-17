import type { ResultCache } from './result-cache';

export interface RunningTask<T, M, P = string> {
  key: string;
  /** Caller data that tells which page the task belongs to. */
  meta: M;
  promise: Promise<{ value: T; reused: boolean }>;
  /** What the task reports it is doing now, such as "Step 2/3"; null until it reports. */
  progress: P | null;
}

export class TaskBusyError extends Error {
  override readonly name = 'TaskBusyError';
}

/**
 * Runs one generation at a time (PROJECT.md §7.1). A task belongs to the panel, not to the view
 * that started it: switching tabs leaves it running, and a returning view joins it through
 * `current`. Only `cancel()` or closing the panel stops it. Results go to the cache.
 */
export class SingleTaskRunner<T, M, P = string> {
  private running: (RunningTask<T, M, P> & { controller: AbortController }) | null = null;
  private readonly listeners = new Set<() => void>();

  constructor(private readonly cache: ResultCache<T>) {}

  get current(): RunningTask<T, M, P> | null {
    return this.running;
  }

  peek(key: string): T | undefined {
    return this.cache.peek(key);
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  async run(
    key: string,
    compute: (signal: AbortSignal, setProgress: (progress: P) => void) => Promise<T>,
    meta: M,
  ): Promise<{ value: T; reused: boolean }> {
    const cached = this.cache.peek(key);
    if (cached !== undefined) return { value: cached, reused: true };
    if (this.running) {
      if (this.running.key === key) return this.running.promise;
      throw new TaskBusyError('Another task is running');
    }

    const controller = new AbortController();
    // The task starts synchronously and may report progress before it is registered below.
    let registered = false;
    let firstProgress: P | null = null;
    const setProgress = (progress: P) => {
      if (!registered) {
        firstProgress = progress;
        return;
      }
      if (this.running?.controller !== controller) return;
      // A new object, so subscribers that compare snapshots by identity see the change.
      this.running = { ...this.running, progress };
      this.notify();
    };
    const promise = this.cache.getOrCompute(key, () => compute(controller.signal, setProgress));
    this.running = { key, meta, promise, controller, progress: firstProgress };
    registered = true;
    this.notify();
    try {
      return await promise;
    } finally {
      if (this.running?.controller === controller) this.running = null;
      this.notify();
    }
  }

  cancel(): void {
    this.running?.controller.abort();
  }

  private notify(): void {
    for (const listener of this.listeners) listener();
  }
}
