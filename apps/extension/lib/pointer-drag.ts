import { useSignalEffect } from '@preact/signals';
import { useRef } from 'preact/hooks';
import { tinykeys } from 'tinykeys';
import { capturePointer, isPrimaryPress } from './pointer';

export interface DragSession {
  /** Follow the pointer; true while the press counts as a drag, false while it is still a click. */
  move: (e: PointerEvent) => boolean;
  /** Clear whatever the drag shows. Runs however it ended, and before `drop`. */
  end: () => void;
  /** Released as a drag, not cancelled. */
  drop: () => void;
}

/**
 * One press at a time, followed on the window until release, cancel, Escape or unmount.
 * The click a drag ends with is swallowed, so a surface can both drag and click.
 */
export function usePointerDrag({
  begin,
  escapeFirst = false,
}: {
  /** The session for this press, or null to leave the press alone. */
  begin: (e: PointerEvent) => DragSession | null;
  /** Take Escape ahead of the global one, which would put the tool away. */
  escapeFirst?: boolean;
}): { onPointerDown: (e: PointerEvent) => void; onClickCapture: (e: MouseEvent) => void } {
  const stop = useRef<(() => void) | null>(null);
  const swallowClick = useRef(false);
  useSignalEffect(() => () => stop.current?.());

  const onPointerDown = (e: PointerEvent) => {
    swallowClick.current = false;
    if (!isPrimaryPress(e) || stop.current) return;
    const session = begin(e);
    if (!session) return;
    const { pointerId, currentTarget } = e;
    let dragging = false;

    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      const was = dragging;
      dragging = session.move(ev);
      if (dragging && !was) capturePointer({ target: currentTarget, pointerId });
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      const released = ev.type === 'pointerup';
      if (released && dragging) move(ev);
      const dropped = released && dragging;
      finish();
      if (dropped) session.drop();
    };
    const unbindKeys = tinykeys(
      window,
      {
        Escape: (ev) => {
          if (!dragging) return;
          ev.preventDefault();
          if (escapeFirst) ev.stopPropagation();
          finish();
        },
      },
      { capture: escapeFirst },
    );
    const finish = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      unbindKeys();
      stop.current = null;
      swallowClick.current = dragging;
      session.end();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    stop.current = finish;
  };

  return {
    onPointerDown,
    onClickCapture: (e) => {
      if (!swallowClick.current) return;
      swallowClick.current = false;
      e.preventDefault();
      e.stopImmediatePropagation();
    },
  };
}
