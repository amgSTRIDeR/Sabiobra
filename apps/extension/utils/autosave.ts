export type AutosaveStatus = 'idle' | 'pending' | 'saving' | 'saved' | 'invalid' | 'failed';

/** What the quiet line by an editor says (plan N3): saving, saved, or why not. */
export interface AutosaveState {
  status: AutosaveStatus;
  /** Why the value is not saved: it fails its check, or storage refused it. */
  message: string | null;
  /** Whether the stored value differs from the one the editor started from. */
  canUndo: boolean;
}

export interface AutosaveOptions<T> {
  save: (value: T) => Promise<void>;
  /** Why a value may not be saved, or null when it may; a value that fails is never stored. */
  check?: (value: T) => string | null;
  /** How long typing pauses before a save, in ms; null saves only on `flush`, as for a name half typed. */
  delay?: number | null;
  onState: (state: AutosaveState) => void;
}

const DELAY = 800;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Saves an editor's value as the user types (plan N3): after a pause, or at once on `flush` (a field
 * left, the panel closed). Saves run one at a time and the newest value is always stored last.
 * `undo` goes back to the value the editor started from, as stored when it opened.
 */
export class Autosave<T> {
  private start: T;
  private stored: T;
  private next: { value: T } | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running: Promise<void> = Promise.resolve();
  private lastStatus: AutosaveStatus = 'idle';
  /** Counts resets: a save queued for an earlier item never changes the state of the current one. */
  private generation = 0;
  private readonly options: AutosaveOptions<T>;

  constructor(initial: T, options: AutosaveOptions<T>) {
    this.start = initial;
    this.stored = initial;
    this.options = options;
  }

  /** A new value from the editor: checked now, saved after the pause. */
  change(value: T): void {
    this.clearTimer();
    const problem = this.options.check?.(value) ?? null;
    if (problem !== null) {
      this.next = null;
      this.emit('invalid', problem);
      return;
    }
    if (same(value, this.stored)) {
      this.next = null;
      this.emit(this.lastStatus === 'invalid' || this.lastStatus === 'pending' ? 'saved' : this.lastStatus, null);
      return;
    }
    this.next = { value };
    this.emit('pending', null);
    const delay = this.options.delay === undefined ? DELAY : this.options.delay;
    if (delay !== null) this.timer = setTimeout(() => void this.flush(), delay);
  }

  /** Saves a waiting value now; resolves once it and any save before it are done. */
  flush(): Promise<void> {
    this.clearTimer();
    const waiting = this.next;
    this.next = null;
    if (waiting !== null) {
      const generation = this.generation;
      this.running = this.running.then(() => this.write(waiting.value, generation));
    }
    return this.running;
  }

  /** Stores the value the editor started from again and returns it, for the editor to show. */
  async undo(): Promise<T> {
    this.clearTimer();
    this.next = null;
    const start = this.start;
    const generation = this.generation;
    this.running = this.running.then(() => this.write(start, generation));
    await this.running;
    return start;
  }

  /**
   * Starts over from a value already stored, as when another item opens; a waiting change is dropped,
   * so `flush` first to keep it.
   */
  reset(value: T): void {
    this.clearTimer();
    this.next = null;
    this.generation += 1;
    this.start = value;
    this.stored = value;
    this.emit('idle', null);
  }

  private async write(value: T, generation: number): Promise<void> {
    const current = () => generation === this.generation;
    if (current() && same(value, this.stored)) {
      this.emit('saved', null);
      return;
    }
    if (current()) this.emit('saving', null);
    try {
      await this.options.save(value);
      if (!current()) return;
      this.stored = value;
      this.emit('saved', null);
    } catch (cause) {
      if (current()) this.emit('failed', `Not saved: ${cause instanceof Error ? cause.message : String(cause)}`);
    }
  }

  private emit(status: AutosaveStatus, message: string | null): void {
    this.lastStatus = status;
    this.options.onState({ status, message, canUndo: !same(this.stored, this.start) });
  }

  private clearTimer(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }
}
