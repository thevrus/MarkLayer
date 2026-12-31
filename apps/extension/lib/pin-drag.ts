import { type CommentSpot, commentCenter, type Point } from '@marklayer/types/ops';
import { type Signal, useSignal } from '@preact/signals';
import { isOwnOp } from './identity';
import { movePin } from './ops';
import { usePointerDrag } from './pointer-drag';
import { toClient } from './scroller';
import { captureTarget, pickElementAtPoint } from './selector';
import { canWrite } from './session-rights';
import type { CommentOp } from './types';

/** Client px a press may wander and still count as a click: a hand on a trackpad is never still. */
const PIN_DRAG_THRESHOLD = 4;

const isPinDrag = ({ x, y }: Point) => Math.hypot(x, y) > PIN_DRAG_THRESHOLD;

/** Only the author moves a pin, and only where they may write at all. Replies have no pin of their own. */
export function canMovePin(op: CommentOp): boolean {
  return canWrite.value && !op.parentId && isOwnOp(op);
}

/**
 * Pointer-drag for a pin. `offset` is the live drag in layer px (client px over
 * `scale`), null at rest; `onDrop` gets the final one. Escape puts the pin back.
 */
export function usePinDrag({ scale, onDrop }: { scale: number; onDrop?: (delta: Point) => void }): {
  offset: Signal<Point | null>;
  onPointerDown?: (e: PointerEvent) => void;
  onClickCapture: (e: MouseEvent) => void;
} {
  const offset = useSignal<Point | null>(null);
  const drag = usePointerDrag({
    begin: (e) => {
      const start = { x: e.clientX, y: e.clientY };
      let dropped: Point | null = null;
      return {
        move: (ev) => {
          const delta = { x: ev.clientX - start.x, y: ev.clientY - start.y };
          // Once it is a drag it stays one, even back over where it started.
          if (!dropped && !isPinDrag(delta)) return false;
          dropped = { x: delta.x / scale, y: delta.y / scale };
          offset.value = dropped;
          return true;
        },
        end: () => {
          offset.value = null;
        },
        drop: () => {
          if (dropped) onDrop?.(dropped);
        },
      };
    },
  });

  return {
    offset,
    onPointerDown: onDrop ? drag.onPointerDown : undefined,
    onClickCapture: drag.onClickCapture,
  };
}

/** The page's own drop: `from` is where the pin sat, in document px. */
export function dropPinOnPage({ opId, from, delta }: { opId: string; from: CommentSpot; delta: Point }) {
  const to = { ...from, x: from.x + delta.x, y: from.y + delta.y };
  const at = toClient(commentCenter(to));
  // Bound exactly as a new pin is; an empty spot binds to the body rather than losing the anchor.
  const el = pickElementAtPoint(at.x, at.y) ?? document.body;
  movePin({
    opId,
    to,
    anchors: { target: captureTarget({ el, anchor: to }) },
    captureViewport: { width: innerWidth, height: innerHeight },
  });
}
