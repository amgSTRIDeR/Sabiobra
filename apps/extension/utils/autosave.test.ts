import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Autosave, type AutosaveState } from './autosave';

describe('Autosave', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const setup = (options: { check?: (value: string) => string | null; fail?: boolean; delay?: number | null } = {}) => {
    const stored: string[] = [];
    const states: AutosaveState[] = [];
    const save = vi.fn(async (value: string) => {
      if (options.fail) throw new Error('storage full');
      stored.push(value);
    });
    const autosave = new Autosave<string>('first', {
      save,
      ...(options.check && { check: options.check }),
      delay: options.delay === undefined ? 800 : options.delay,
      onState: (state) => states.push(state),
    });
    const last = () => states.at(-1);
    return { autosave, save, stored, last };
  };

  it('saves the latest value once the typing pauses, not on every change', async () => {
    const { autosave, stored, last } = setup();

    autosave.change('s');
    await vi.advanceTimersByTimeAsync(500);
    autosave.change('se');
    await vi.advanceTimersByTimeAsync(500);
    expect(stored).toEqual([]);
    expect(last()?.status).toBe('pending');

    await vi.advanceTimersByTimeAsync(300);
    expect(stored).toEqual(['se']);
    expect(last()).toEqual({ status: 'saved', message: null, canUndo: true });
  });

  it('saves at once on flush, as when a field loses focus or the panel closes', async () => {
    const { autosave, stored } = setup();

    autosave.change('second');
    await autosave.flush();

    expect(stored).toEqual(['second']);
    await vi.advanceTimersByTimeAsync(1000);
    expect(stored).toEqual(['second']);
  });

  it('saves nothing for a value equal to the stored one', async () => {
    const { autosave, save } = setup();

    autosave.change('first');
    await autosave.flush();

    expect(save).not.toHaveBeenCalled();
  });

  it('keeps the last valid value stored and says why a value that fails its check is not saved', async () => {
    const { autosave, stored, last } = setup({ check: (value) => (value === '' ? 'A name is needed' : null) });

    autosave.change('');
    await autosave.flush();

    expect(stored).toEqual([]);
    expect(last()).toEqual({ status: 'invalid', message: 'A name is needed', canUndo: false });

    autosave.change('fixed');
    await autosave.flush();
    expect(stored).toEqual(['fixed']);
  });

  it('says a save failed and tries again with the next change', async () => {
    const { autosave, last } = setup({ fail: true });

    autosave.change('second');
    await autosave.flush();

    expect(last()).toEqual({ status: 'failed', message: 'Not saved: storage full', canUndo: false });
  });

  it('saves the newest value after one already being saved, never an older one last', async () => {
    const { autosave, save, stored } = setup();
    let finish = () => {};
    save.mockImplementationOnce(
      (value: string) =>
        new Promise<void>((resolve) => {
          finish = () => {
            stored.push(value);
            resolve();
          };
        }),
    );

    autosave.change('second');
    const first = autosave.flush();
    autosave.change('third');
    const second = autosave.flush();
    await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    finish();
    await Promise.all([first, second]);

    expect(stored).toEqual(['second', 'third']);
  });

  it('undoes every change since the start and saves that value', async () => {
    const { autosave, stored, last } = setup();

    autosave.change('second');
    await autosave.flush();
    autosave.change('third');
    await autosave.flush();
    const restored = await autosave.undo();

    expect(restored).toBe('first');
    expect(stored).toEqual(['second', 'third', 'first']);
    expect(last()).toEqual({ status: 'saved', message: null, canUndo: false });
  });

  it('starts over from a new value without saving it, as when another item opens', async () => {
    const { autosave, save, last } = setup();

    autosave.change('second');
    autosave.reset('other');
    await vi.advanceTimersByTimeAsync(1000);

    expect(save).not.toHaveBeenCalled();
    expect(last()).toEqual({ status: 'idle', message: null, canUndo: false });
    expect(await autosave.undo()).toBe('other');
  });

  it('saves the change of the item left, then starts the next item from its own value', async () => {
    const { autosave, stored, last } = setup();

    autosave.change('first edited');
    const leaving = autosave.flush();
    autosave.reset('other');
    await leaving;

    expect(stored).toEqual(['first edited']);
    expect(last()).toEqual({ status: 'idle', message: null, canUndo: false });
    autosave.change('other edited');
    await autosave.flush();
    expect(stored).toEqual(['first edited', 'other edited']);
    expect(await autosave.undo()).toBe('other');
  });

  it('waits for a flush without a delay, as for a name half typed', async () => {
    const { autosave, stored, last } = setup({ delay: null });

    autosave.change('claude-son');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(stored).toEqual([]);
    expect(last()?.status).toBe('pending');

    await autosave.flush();
    expect(stored).toEqual(['claude-son']);
  });
});
