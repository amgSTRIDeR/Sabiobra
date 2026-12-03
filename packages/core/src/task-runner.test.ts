import { describe, expect, it, vi } from 'vitest';
import { ResultCache } from './result-cache';
import { SingleTaskRunner, TaskBusyError } from './task-runner';

type Meta = { tabId: number };

/** A computation that waits until the test resolves it or its signal aborts. */
function deferred() {
  let resolve!: (value: string) => void;
  let receivedSignal: AbortSignal | undefined;
  const compute = vi.fn((signal: AbortSignal) => {
    receivedSignal = signal;
    return new Promise<string>((res, reject) => {
      resolve = res;
      signal.addEventListener('abort', () => reject(new Error('cancelled')));
    });
  });
  return { compute, resolve: (value: string) => resolve(value), signal: () => receivedSignal };
}

function runner() {
  return new SingleTaskRunner<string, Meta>(new ResultCache<string>(5));
}

describe('SingleTaskRunner', () => {
  it('exposes the running task until it finishes, then caches the result', async () => {
    const tasks = runner();
    const task = deferred();

    const result = tasks.run('a', task.compute, { tabId: 1 });
    expect(tasks.current).toMatchObject({ key: 'a', meta: { tabId: 1 } });
    task.resolve('A');

    await expect(result).resolves.toEqual({ value: 'A', reused: false });
    expect(tasks.current).toBeNull();
    await expect(tasks.run('a', task.compute, { tabId: 1 })).resolves.toEqual({ value: 'A', reused: true });
    expect(task.compute).toHaveBeenCalledTimes(1);
  });

  it('lets a returning caller join the running task instead of starting another', async () => {
    const tasks = runner();
    const task = deferred();
    const first = tasks.run('a', task.compute, { tabId: 1 });

    const joined = tasks.current?.promise;
    task.resolve('A');

    await expect(joined).resolves.toEqual({ value: 'A', reused: false });
    await expect(first).resolves.toEqual({ value: 'A', reused: false });
    expect(task.compute).toHaveBeenCalledTimes(1);
  });

  it('refuses a second task while one is running', async () => {
    const tasks = runner();
    const task = deferred();
    void tasks.run('a', task.compute, { tabId: 1 });

    await expect(tasks.run('b', vi.fn(), { tabId: 2 })).rejects.toBeInstanceOf(TaskBusyError);
  });

  it('returns a cached result even while another task is running', async () => {
    const tasks = runner();
    await tasks.run('a', async () => 'A', { tabId: 1 });
    const task = deferred();
    void tasks.run('b', task.compute, { tabId: 2 });

    await expect(tasks.run('a', vi.fn(), { tabId: 1 })).resolves.toEqual({ value: 'A', reused: true });
  });

  it('cancels the running task through its signal and keeps nothing', async () => {
    const tasks = runner();
    const task = deferred();
    const result = tasks.run('a', task.compute, { tabId: 1 });

    tasks.cancel();

    await expect(result).rejects.toThrow('cancelled');
    expect(task.signal()?.aborted).toBe(true);
    expect(tasks.current).toBeNull();
    expect(tasks.peek('a')).toBeUndefined();
  });

  it('frees the runner after a failure', async () => {
    const tasks = runner();

    await expect(tasks.run('a', async () => Promise.reject(new Error('timeout')), { tabId: 1 })).rejects.toThrow(
      'timeout',
    );
    expect(tasks.current).toBeNull();
    await expect(tasks.run('a', async () => 'A', { tabId: 1 })).resolves.toEqual({ value: 'A', reused: false });
  });

  it('publishes progress reported by the running task', async () => {
    const tasks = runner();
    const listener = vi.fn();
    tasks.subscribe(listener);
    let report!: (progress: string) => void;
    let finish!: (value: string) => void;
    const result = tasks.run(
      'a',
      (_signal, setProgress) => {
        report = setProgress;
        return new Promise<string>((resolve) => (finish = resolve));
      },
      { tabId: 1 },
    );
    expect(tasks.current?.progress).toBeNull();

    report('Step 2/3');

    expect(tasks.current).toMatchObject({ key: 'a', progress: 'Step 2/3' });
    expect(listener).toHaveBeenCalledTimes(2);
    finish('A');
    await result;
    report('late');
    expect(tasks.current).toBeNull();
  });

  it('publishes progress the task reports as soon as it starts', async () => {
    const tasks = runner();
    const task = deferred();

    const result = tasks.run(
      'a',
      (signal, setProgress) => {
        setProgress('Step 1/3');
        return task.compute(signal);
      },
      { tabId: 1 },
    );
    await Promise.resolve();

    expect(tasks.current?.progress).toBe('Step 1/3');
    task.resolve('A');
    await result;
  });

  it('notifies subscribers when a task starts and ends, until they unsubscribe', async () => {
    const tasks = runner();
    const listener = vi.fn();
    const unsubscribe = tasks.subscribe(listener);
    const task = deferred();

    const result = tasks.run('a', task.compute, { tabId: 1 });
    expect(listener).toHaveBeenCalledTimes(1);
    task.resolve('A');
    await result;
    expect(listener).toHaveBeenCalledTimes(2);

    unsubscribe();
    await tasks.run('b', async () => 'B', { tabId: 1 });
    expect(listener).toHaveBeenCalledTimes(2);
  });
});
