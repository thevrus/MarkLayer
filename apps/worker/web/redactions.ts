import type { AnchorStrategy } from '@ext/lib/anchor';
import type { Box } from '@ext/lib/pin-shot';
import type { RedactOp } from '@ext/lib/types';
import { DEFAULT_DEVICE, type DeviceMode, type PageAnchor } from '@marklayer/types/ops';

export type Placed = Box & { strategy: AnchorStrategy | null };

/**
 * Every redaction in the room placed for this view, whatever device it was drawn on:
 * a desktop box is still customer data on the phone layout. One drawn elsewhere that
 * no anchor carries here has no honest position, so this throws and the shot drops.
 */
export function redactionBoxes({
  ops,
  device,
  place,
}: {
  ops: readonly RedactOp[];
  device: DeviceMode;
  place: (op: RedactOp) => Placed;
}): Box[] {
  return ops.map((op) => {
    const { strategy, ...box } = place(op);
    if (strategy === null && (op.device ?? DEFAULT_DEVICE) !== device) {
      throw new Error('A redaction from another device cannot be placed on this one');
    }
    return box;
  });
}

/**
 * A redaction on a rendered PDF or image, placed by both of its corners' page anchors.
 * Scale is never inferred: an image is not upscaled past its natural width and a PDF
 * fits the frame minus its scrollbar, so no one ratio of frame widths is right.
 */
export function placeOnPage({
  op,
  resolve,
  frameWidth,
}: {
  op: RedactOp;
  /** A page anchor in the framed document's current px, undefined when its page is not there. */
  resolve: (anchor: PageAnchor) => { x: number; y: number } | undefined;
  frameWidth: number;
}): Placed {
  const width = Math.abs(op.endX - op.startX);
  const height = Math.abs(op.endY - op.startY);
  const x = Math.min(op.startX, op.endX);
  const y = Math.min(op.startY, op.endY);
  const start = op.pdf ? resolve(op.pdf) : undefined;
  const end = op.pdfEnd ? resolve(op.pdfEnd) : undefined;
  if (start && end) {
    return {
      x: Math.min(start.x, end.x),
      y: Math.min(start.y, end.y),
      width: Math.abs(end.x - start.x),
      height: Math.abs(end.y - start.y),
      strategy: 'page',
    };
  }
  // No second corner (an op from before it was stored): its stored box is only true at the width it was drawn at.
  const sameWidth = op.captureViewport?.width === frameWidth;
  return { x, y, width, height, strategy: sameWidth ? 'page' : null };
}
