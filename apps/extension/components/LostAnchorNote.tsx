import { cn } from '@marklayer/ui/cn';
import { Unlink } from 'lucide-preact';
import { canMovePin } from '../lib/pin-drag';
import type { CommentOp } from '../lib/types';

/** Why a pin is dashed: its element is gone, so the pin may point at something unrelated. */
export function LostAnchorNote({ op, class: cls }: { op: CommentOp; class?: string }) {
  return (
    <p class={cn('m-0 flex gap-item text-meta text-(--ds-gray-900)', cls)} data-lost-anchor>
      <span class="grid h-lh shrink-0 place-items-center">
        <Unlink size={12} strokeWidth={1.75} aria-hidden="true" />
      </span>
      <span>
        Element not found. The pin is at its last position.
        {canMovePin(op) && ' Drag it to attach it again.'}
      </span>
    </p>
  );
}
