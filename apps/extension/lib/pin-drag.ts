import type { Point } from '@marklayer/types/ops';
import { type Signal, useSignal, useSignalEffect } from '@preact/signals';
import { useRef } from 'preact/hooks';
import { tinykeys } from 'tinykeys';
import { localUser } from './identity';
import { movePin } from './ops';
import { capturePointer, isPrimaryPress } from './pointer';
import { toClient } from './scroller';
import { captureTarget, pickElementAtPoint } from './selector';
import { canWrite } from './session-rights';
import type { CommentOp } from './types';

/** Client px a press may wander and still count as a click: a hand on a trackpad is never still. */
export const PIN_DRAG_THRESHOLD = 4;

export const isPinDrag = ({ x, y }: Point) => Math.hypot(x, y) > PIN_DRAG_THRESHOLD;

/** Only the author moves a pin, and only where they may write at all. Replies have no pin of their own. */
export function canMovePin(op: CommentOp): boolean {
  return canWrite.value && !op.parentId && Boolean(op.authorId) && op.authorId === localUser.id;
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
  const stop = useRef<(() => void) | null>(null);
  // The click that ends a drag is not a click on the pin.
  const swallowClick = useRef(false);
  useSignalEffect(() => () => stop.current?.());

  const onPointerDown = (e: PointerEvent) => {
    swallowClick.current = false;
    if (!isPrimaryPress(e) || stop.current) return;
    const { pointerId, currentTarget } = e;
    const start = { x: e.clientX, y: e.clientY };
    let dragging = false;

    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      const delta = { x: ev.clientX - start.x, y: ev.clientY - start.y };
      if (!dragging) {
        if (!isPinDrag(delta)) return;
        dragging = true;
        capturePointer({ target: currentTarget, pointerId });
      }
      offset.value = { x: delta.x / scale, y: delta.y / scale };
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      const dropped = offset.peek();
      finish();
      if (ev.type === 'pointerup' && dropped) onDrop?.(dropped);
    };
    const unbindKeys = tinykeys(window, {
      Escape: (ev) => {
        if (!dragging) return;
        ev.preventDefault();
        finish();
      },
    });
    const finish = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      unbindKeys();
      stop.current = null;
      swallowClick.current = dragging;
      offset.value = null;
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    stop.current = finish;
  };

  return {
    offset,
    onPointerDown: onDrop ? onPointerDown : undefined,
    onClickCapture: (e) => {
      if (!swallowClick.current) return;
      swallowClick.current = false;
      e.preventDefault();
      e.stopImmediatePropagation();
    },
  };
}

/** The page's own drop: `from` is where the pin sat, in document px. */
export function dropPinOnPage({ opId, from, delta }: { opId: string; from: Point; delta: Point }) {
  const to = { x: from.x + delta.x, y: from.y + delta.y };
  const at = toClient(to);
  // Bound exactly as a new pin is; an empty spot binds to the body rather than losing the anchor.
  const el = pickElementAtPoint(at.x, at.y) ?? document.body;
  movePin({
    opId,
    to,
    anchors: { target: captureTarget({ el, anchor: to }) },
    captureViewport: { width: innerWidth, height: innerHeight },
  });
}
