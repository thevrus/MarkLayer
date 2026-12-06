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
