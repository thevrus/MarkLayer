import type { AnchorStrategy } from '@ext/lib/anchor';
import type { Box } from '@ext/lib/pin-shot';
import type { RedactOp } from '@ext/lib/types';
import { DEFAULT_DEVICE, type DeviceMode } from '@marklayer/types/ops';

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
 * A redaction on a rendered PDF or image: its page anchor moves the corner, and the
 * document is fit to the frame's width, so its size scales by the width it was drawn
 * at. Without that width it is unplaceable anywhere but where it was drawn.
 */
export function placeOnPage({
  op,
  at,
  frameWidth,
}: {
  op: RedactOp;
  at: { x: number; y: number; strategy: AnchorStrategy | null };
  frameWidth: number;
}): Placed {
  const width = Math.abs(op.endX - op.startX);
  const height = Math.abs(op.endY - op.startY);
  const drawnAt = op.captureViewport?.width;
  if (!drawnAt || !frameWidth) return { x: at.x, y: at.y, width, height, strategy: null };
  const k = frameWidth / drawnAt;
  return { x: at.x, y: at.y, width: width * k, height: height * k, strategy: at.strategy };
}
