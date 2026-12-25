import { useCallback, useEffect, useRef, useState } from 'react';
import { Autosave, type AutosaveState } from '@/utils/autosave';

const IDLE: AutosaveState = { status: 'idle', message: null, canUndo: false };

/**
 * Saves an editor's value as the user types (plan N3). `ready` turns true once the stored value is
 * read; `item` names what is edited (a skill's ID): a new one starts over, after the old one's
 * waiting change is saved. A waiting change is saved at once when the panel hides or the editor
 * goes away, and when a field inside `area` loses focus.
 */
export function useAutosave<T>(props: {
  value: T;
  ready: boolean;
  item?: string;
  save: (value: T) => Promise<void>;
  check?: (value: T) => string | null;
  /** Null saves only when a field is left, or on `commit`. */
  delay?: number | null;
}) {
  const { value, ready, item = '' } = props;
  const [state, setState] = useState<AutosaveState>(IDLE);
  // The latest save and check, so a re-render never needs a new controller.
  const latest = useRef(props);
  latest.current = props;
  const autosave = useRef<Autosave<T> | null>(null);
  autosave.current ??= new Autosave<T>(value, {
    save: (next) => latest.current.save(next),
    check: (next) => latest.current.check?.(next) ?? null,
    onState: setState,
    ...(props.delay !== undefined && { delay: props.delay }),
  });
  const controller = autosave.current;

  // A newly read or newly opened item is the starting point, not a change to save.
  const started = ready ? item : null;
  useEffect(() => {
    if (started === null) return;
    // The old item's waiting change is queued with its own value before the controller starts over.
    void controller.flush();
    controller.reset(latest.current.value);
  }, [started, controller]);

  const text = JSON.stringify(value);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `text` stands for `value`, compared by content.
  useEffect(() => {
    if (started !== null) controller.change(latest.current.value);
  }, [text, started, controller]);

  useEffect(() => {
    const hidden = () => {
      if (document.visibilityState === 'hidden') void controller.flush();
    };
    const leave = () => void controller.flush();
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('pagehide', leave);
    return () => {
      document.removeEventListener('visibilitychange', hidden);
      window.removeEventListener('pagehide', leave);
      void controller.flush();
    };
  }, [controller]);

  // Leaving any field of the editor saves at once.
  const area = useCallback(
    (element: HTMLElement | null) => {
      if (element === null) return;
      const leave = () => void controller.flush();
      element.addEventListener('focusout', leave);
      return () => element.removeEventListener('focusout', leave);
    },
    [controller],
  );

  return {
    state,
    /** A ref for the editor's element: a field in it losing focus saves at once. */
    area,
    /** Saves a waiting change now, as when a field loses focus; resolves once it is stored. */
    flush: () => controller.flush(),
    /** Saves a chosen value at once, as a pick in a list. */
    commit: (next: T) => {
      controller.change(next);
      return controller.flush();
    },
    /** Stores the starting value again and returns it, for the editor to show. */
    undo: () => controller.undo(),
  };
}
