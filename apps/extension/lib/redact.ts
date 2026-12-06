import { type PageAnchor, REDACT_FILL, type RedactOp, redactTarget, type TargetElement } from '@marklayer/types/ops';
import { nanoid } from 'nanoid';
import { type AnchorContext, type AnchorStrategy, reprojectBox } from './anchor';
import type { AreaRect } from './area-rect';
import { redacts } from './ops';
import type { Box } from './pin-shot';
import { scrollOffset } from './scroller';

/** A new redaction over `rect` (document px), anchored like an area. */
export function redactOpFrom({
  rect: r,
  target,
  pdf,
  pdfEnd,
  captureViewport,
}: {
  rect: AreaRect;
  target: TargetElement | undefined;
  /** A document page's anchor, on a PDF or image the web app renders itself. */
  pdf?: PageAnchor;
  /** The same for the bottom-right corner. */
  pdfEnd?: PageAnchor;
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
    pdf,
    pdfEnd,
    captureViewport,
  };
}

/** Where a redaction sits now, in document px, re-anchored and rescaled like an area; `strategy` null when unanchored. */
export function redactDocBox({ op, ctx }: { op: RedactOp; ctx?: AnchorContext }): Box & {
  strategy: AnchorStrategy | null;
} {
  const { target, startX, startY, endX, endY } = op;
  return reprojectBox({ target, startX, startY, endX, endY, ctx });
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
    const { x, y, width, height, strategy } = redactDocBox({ op });
    // Unanchored, its stored box is a phone's layout, not this page's: drop the shot instead.
    if (strategy === null && op.device && op.device !== 'desktop') throw new Error('Redaction cannot be placed here');
    return { x: x - sx, y: y - sy, width, height };
  });
}
