import type { CommentSpot, Point } from '@marklayer/types/ops';
import { type ReadonlySignal, useSignal } from '@preact/signals';
import { dragRect } from './area-rect';
import { usePointerDrag } from './pointer-drag';

/** Smaller than this on either side is a click with a shaky hand, not a region. */
const MIN_REGION = 6;

/**
 * Drag to draw a comment's region, on a surface whose plain click places a pin. Mouse and
 * pen only: a finger's drag there scrolls the page. Shift squares the box, Alt grows it from
 * its centre, Escape drops it. `toDoc` is read per event, so a scroll mid-drag stretches the box.
 */
export function useRegionDrag({
  toDoc,
  onDraw,
}: {
  toDoc: (e: PointerEvent) => Point;
  onDraw: (spot: CommentSpot) => void;
}): {
  /** The box being drawn, as the comment it would become. */
  drawing: ReadonlySignal<CommentSpot | null>;
  handlers: ReturnType<typeof usePointerDrag> & { onMouseDown: (e: MouseEvent) => void };
} {
  const drawing = useSignal<CommentSpot | null>(null);
  const drag = usePointerDrag({
    escapeFirst: true,
    begin: (e) => {
      // A press on a pin inside the surface belongs to the pin.
      if (e.pointerType === 'touch' || e.target !== e.currentTarget) return null;
      const start = toDoc(e);
      let spot: CommentSpot | null = null;
      return {
        move: (ev) => {
          const p = toDoc(ev);
          const r = dragRect({ sx: start.x, sy: start.y, px: p.x, py: p.y, shift: ev.shiftKey, alt: ev.altKey });
          const drawn = r.w >= MIN_REGION && r.h >= MIN_REGION;
          spot = drawn ? { x: r.x + r.w, y: r.y, region: { width: r.w, height: r.h } } : null;
          drawing.value = spot;
          return drawn;
        },
        end: () => {
          drawing.value = null;
        },
        drop: () => {
          if (spot) onDraw(spot);
        },
      };
    },
  });

  return {
    drawing,
    handlers: {
      ...drag,
      // Or the drag selects the text around the surface.
      onMouseDown: (e) => {
        if (e.target === e.currentTarget) e.preventDefault();
      },
    },
  };
}
