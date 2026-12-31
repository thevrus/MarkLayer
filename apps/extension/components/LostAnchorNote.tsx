import { cn } from '@marklayer/ui/cn';
import { EyeOff, Unlink } from 'lucide-preact';
import { canMovePin } from '../lib/pin-drag';
import type { CommentOp } from '../lib/types';

/** Why a pin is dashed: its element is gone or hidden, so the pin may point at something unrelated. */
export function LostAnchorNote({
  op,
  hidden = false,
  class: cls,
}: {
  op: CommentOp;
  /** Still on the page but not showing: the pin goes back by itself, so there is nothing to re-attach. */
  hidden?: boolean;
  class?: string;
}) {
  const Icon = hidden ? EyeOff : Unlink;
  return (
    <p class={cn('m-0 flex gap-item text-meta text-(--ds-gray-900)', cls)} data-lost-anchor>
      <span class="grid h-lh shrink-0 place-items-center">
        <Icon size={12} strokeWidth={1.75} aria-hidden="true" />
      </span>
      <span>
        {hidden ? 'Element is hidden right now.' : 'Element not found.'} The pin is at its last position.
        {!hidden && canMovePin(op) && ' Drag it to attach it again.'}
      </span>
    </p>
  );
}
