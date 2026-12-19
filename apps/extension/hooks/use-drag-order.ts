import { type DragEvent, type KeyboardEvent, useState } from 'react';
import { dropMark, dropPlace } from '@/utils/drag-order';

/**
 * Reordering a list: an item drags from anywhere on it, its buttons still click, or with `byHandle`
 * only while its handle is held, when a click on the item itself does something. With the keyboard,
 * the arrows on its handle move it one place. `onMove` gets the item and its new index among the
 * others.
 */
export function useDragOrder(
  ids: readonly string[],
  onMove: (id: string, index: number) => void,
  options: { byHandle?: boolean } = {},
) {
  const [grabbed, setGrabbed] = useState<string | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [gap, setGap] = useState<number | null>(null);

  const from = dragging === null ? -1 : ids.indexOf(dragging);
  const mark = dropMark(from, gap);
  const end = () => {
    setGrabbed(null);
    setDragging(null);
    setGap(null);
  };

  return {
    /** The marks of an item: dragged, or where the dragged one would land. */
    classes: (id: string, index: number) =>
      [
        mark === index && 'drop-before',
        mark === ids.length && index === ids.length - 1 && 'drop-after',
        dragging === id && 'dragging',
      ].filter((mark): mark is string => typeof mark === 'string'),
    item: (id: string, index: number, name: string) => ({
      draggable: options.byHandle !== true || grabbed === id,
      onDragStart: (event: DragEvent<HTMLElement>) => {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', name);
        setDragging(id);
      },
      onDragOver: (event: DragEvent<HTMLElement>) => {
        if (dragging === null) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        const box = event.currentTarget.getBoundingClientRect();
        setGap(index + (event.clientY > box.top + box.height / 2 ? 1 : 0));
      },
      onDrop: (event: DragEvent<HTMLElement>) => {
        event.preventDefault();
        if (dragging !== null && mark !== null) onMove(dragging, dropPlace(from, mark));
        end();
      },
      onDragEnd: end,
    }),
    handle: (id: string, index: number) => ({
      onPointerDown: () => setGrabbed(id),
      onPointerUp: () => setGrabbed(null),
      onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
        const step = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
        if (step === 0) return;
        event.preventDefault();
        onMove(id, index + step);
      },
    }),
  };
}
