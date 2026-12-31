import { KeyboardSensor, MouseSensor, TouchSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { arrayMove, sortableKeyboardCoordinates } from "@dnd-kit/sortable";

/** Drag to sort, while a click or tap still opens the thing being sorted. */
export function useSortSensors() {
  return useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // Hold to drag on phones so the page still scrolls and taps still open.
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
    // Space picks up; Enter is left to open.
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
      keyboardCodes: { start: ["Space"], cancel: ["Escape"], end: ["Space", "Enter"] },
    }),
  );
}

/** The new order after a drop, or null if nothing moved. */
export function moved<T extends string>(e: DragEndEvent, ids: T[]): T[] | null {
  const from = ids.indexOf(e.active.id as T);
  const to = e.over ? ids.indexOf(e.over.id as T) : -1;
  return from < 0 || to < 0 || from === to ? null : arrayMove(ids, from, to);
}
