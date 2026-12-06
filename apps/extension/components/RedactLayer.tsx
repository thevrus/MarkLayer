import { REDACT_FILL } from '@marklayer/types/ops';
import { useSignal } from '@preact/signals';
import type { TargetedEvent } from 'preact';
import { track } from '../lib/analytics';
import { dragRect } from '../lib/area-rect';
import { openContextMenu } from '../lib/context-menu';
import { hostMutationTick, scrollTick } from '../lib/host-mutations';
import { deleteOp, pushOp, redacts } from '../lib/ops';
import { MARKER_LAYER } from '../lib/popover';
import { redactDocBox, redactOpFrom } from '../lib/redact';
import { toClient, toDoc } from '../lib/scroller';
import { captureTarget, pickElementAtPoint } from '../lib/selector';
import { activeTool } from '../lib/tool-state';
import type { RedactOp } from '../lib/types';

/** Smaller than this is a click, not a box anyone meant to hide something with. */
export const MIN_REDACT_PX = 4;

export const redactMenuItems = (op: RedactOp) => [
  { label: 'Remove redaction', icon: 'clear' as const, danger: true, triage: true, onClick: () => deleteOp(op.id) },
];

function RedactShape({ op }: { op: RedactOp }) {
  scrollTick.value;
  hostMutationTick.value;
  const box = redactDocBox({ op });
  const { x, y } = toClient(box);
  return (
    <div
      class="absolute pointer-events-auto"
      style={{ left: x, top: y, width: box.width, height: box.height, background: REDACT_FILL }}
      onContextMenu={(e) => openContextMenu(e, redactMenuItems(op))}
    />
  );
}

/**
 * Redactions over the live page, and the drag that draws one. Mounted outside the
 * markers toggle on purpose: hiding annotations must never unhide what they cover.
 */
export function RedactLayer() {
  const start = useSignal<{ x: number; y: number } | null>(null);
  const cur = useSignal<{ x: number; y: number } | null>(null);
  const isTool = activeTool.value === 'redact';

  const onPointerDown = (e: TargetedEvent<HTMLDivElement, PointerEvent>) => {
    if (!isTool || e.button !== 0) return;
    e.preventDefault();
    const at = toDoc({ x: e.clientX, y: e.clientY });
    start.value = at;
    cur.value = at;
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: PointerEvent) => {
    if (start.value) cur.value = toDoc({ x: e.clientX, y: e.clientY });
  };
  const onPointerUp = (e: TargetedEvent<HTMLDivElement, PointerEvent>) => {
    const s = start.value;
    if (!s) return;
    e.currentTarget.releasePointerCapture(e.pointerId);
    const end = toDoc({ x: e.clientX, y: e.clientY });
    start.value = null;
    cur.value = null;
    const r = dragRect({ sx: s.x, sy: s.y, px: end.x, py: end.y, shift: e.shiftKey, alt: e.altKey });
    if (r.w < MIN_REDACT_PX || r.h < MIN_REDACT_PX) return;
    const { x: cx, y: cy } = toClient({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
    const el = pickElementAtPoint(cx, cy);
    pushOp(
      redactOpFrom({
        rect: r,
        target: el ? captureTarget({ el, anchor: { x: r.x, y: r.y } }) : undefined,
        captureViewport: { width: innerWidth, height: innerHeight },
      }),
    );
    track('redact_committed', { width: Math.round(r.w), height: Math.round(r.h) });
  };

  const s = start.value;
  const c = cur.value;
  const drawing = s && c ? dragRect({ sx: s.x, sy: s.y, px: c.x, py: c.y, shift: false, alt: false }) : null;

  return (
    <div
      class={MARKER_LAYER}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      style={{
        pointerEvents: isTool ? 'auto' : 'none',
        cursor: isTool ? 'crosshair' : 'default',
        touchAction: isTool ? 'none' : undefined,
      }}
    >
      {redacts.value.map((op) => (
        <RedactShape key={op.id} op={op} />
      ))}
      {drawing && (
        <div
          class="absolute pointer-events-none"
          style={{
            left: toClient(drawing).x,
            top: toClient(drawing).y,
            width: drawing.w,
            height: drawing.h,
            background: REDACT_FILL,
          }}
        />
      )}
    </div>
  );
}
