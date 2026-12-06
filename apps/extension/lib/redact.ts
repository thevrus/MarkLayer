import { REDACT_FILL, type RedactOp, type TargetElement } from '@marklayer/types/ops';
import { nanoid } from 'nanoid';
import { type AnchorContext, reprojectBox } from './anchor';
import type { AreaRect } from './area-rect';
import { redacts } from './ops';
import type { Box } from './pin-shot';
import { scrollOffset } from './scroller';

/**
 * The element anchor a redaction may store: only what positions the box. The
 * text, markup and attributes `captureTarget` records are the very content the
 * redaction hides, and an op is readable by anyone with the link.
 */
export function redactTarget(t: TargetElement | undefined): TargetElement | undefined {
  if (!t) return undefined;
  return { selector: t.selector, tag: t.tag, markdown: '', rect: t.rect, offsetX: t.offsetX, offsetY: t.offsetY };
}

/** A new redaction over `rect` (document px), anchored like an area. */
export function redactOpFrom({
  rect: r,
  target,
  captureViewport,
}: {
  rect: AreaRect;
  target: TargetElement | undefined;
  captureViewport: { width: number; height: number };
}): RedactOp {
  return {
    id: nanoid(),
    tool: 'redact',
    color: REDACT_FILL,
    lineWidth: 0,
    startX: r.x,
    startY: r.y,
    endX: r.x + r.w,
    endY: r.y + r.h,
    ts: Date.now(),
    target: redactTarget(target),
    captureViewport,
  };
}

/** Where a redaction sits now, in document px, re-anchored and rescaled like an area. */
export function redactDocBox({ op, ctx }: { op: RedactOp; ctx?: AnchorContext }): Box {
  const { target, startX, startY, endX, endY } = op;
  const { x, y, width, height } = reprojectBox({ target, startX, startY, endX, endY, ctx });
  return { x, y, width, height };
}

/**
 * The device-px rects to fill on a shot of `crop`, clipped to it. `boxes` share the
 * crop's coordinates; edges round outward so a fractional DPR never leaves a
 * half-covered pixel row of what is underneath.
 */
export function redactRectsForCrop({
  boxes,
  crop,
  perCssPx,
}: {
  boxes: readonly Box[];
  crop: Box;
  perCssPx: number;
}): Box[] {
  const out: Box[] = [];
  for (const b of boxes) {
    const x0 = Math.max(b.x, crop.x) - crop.x;
    const y0 = Math.max(b.y, crop.y) - crop.y;
    const x1 = Math.min(b.x + b.width, crop.x + crop.width) - crop.x;
    const y1 = Math.min(b.y + b.height, crop.y + crop.height) - crop.y;
    if (x1 <= x0 || y1 <= y0) continue;
    const x = Math.floor(x0 * perCssPx);
    const y = Math.floor(y0 * perCssPx);
    out.push({ x, y, width: Math.ceil(x1 * perCssPx) - x, height: Math.ceil(y1 * perCssPx) - y });
  }
  return out;
}

/** Fill every redaction over a shot of `crop` already drawn on `ctx`. */
export function paintRedactions({
  ctx,
  boxes,
  crop,
  perCssPx,
}: {
  ctx: CanvasRenderingContext2D;
  boxes: readonly Box[];
  crop: Box;
  perCssPx: number;
}) {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  ctx.fillStyle = REDACT_FILL;
  for (const r of redactRectsForCrop({ boxes, crop, perCssPx })) ctx.fillRect(r.x, r.y, r.width, r.height);
  ctx.restore();
}

/**
 * Redaction boxes read on both sides of a capture: a scroll during its paint wait
 * would otherwise leave the box where the page no longer is. Covering both is cheap.
 */
export async function shootRedacted<T>({
  shoot,
  redactions,
}: {
  shoot: () => Promise<T>;
  redactions: () => Box[];
}): Promise<{ image: T; boxes: Box[] }> {
  const before = redactions();
  const image = await shoot();
  return { image, boxes: [...before, ...redactions()] };
}

/** This page's redactions in viewport px, the coordinates the extension's shots crop in. */
export function viewportRedactions(): Box[] {
  const { x: sx, y: sy } = scrollOffset(window);
  return redacts.peek().map((op) => {
    const b = redactDocBox({ op });
    return { ...b, x: b.x - sx, y: b.y - sy };
  });
}
