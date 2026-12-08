import { geist } from '@ext/lib/geist';
import { localUser } from '@ext/lib/identity';
import { operations } from '@ext/lib/ops';
import { lsGet, lsSet } from '@ext/lib/storage';
import { SHORTCUTS } from '@ext/lib/tools';
import { TOOL_CATALOG } from '@marklayer/types/tools';
import { cn } from '@marklayer/ui/cn';
import { computed, signal, useSignalEffect } from '@preact/signals';
import { X } from 'lucide-preact';
import { DEMO_ROOM } from '../../shared/demo-room';
import { arrivedOnShareLink, capture } from '../analytics';
import { annotationId } from '../projects';
import { compactChrome, isReadonly, isStillFrame } from '../viewer-state';

const SEEN_KEY = 'ml-guest-hint-seen';
const dismissed = signal(lsGet(SEEN_KEY) === '1');
/** Shown this load, so a first post only counts as the hint working when the hint was there. */
const shown = signal(false);

/** Nothing in the room is ours: the nearest the client gets to "not the creator" without accounts. */
const authoredHere = computed(() => operations.value.some((op) => 'authorId' in op && op.authorId === localUser.id));

const visible = computed(
  () =>
    arrivedOnShareLink() &&
    !dismissed.value &&
    !isStillFrame.value &&
    annotationId.value !== DEMO_ROOM.id &&
    !authoredHere.value,
);

const variant = () => (isReadonly.peek() ? 'readonly' : 'edit');

function dismiss(how: 'closed' | 'posted') {
  dismissed.value = true;
  lsSet(SEEN_KEY, '1');
  capture('guest_hint_dismissed', { how, variant: variant() });
}

/**
 * First visit to someone else's link: how to leave a comment, in three steps,
 * above the bar it points at. A view-only link gets one line instead.
 */
export function GuestHint() {
  useSignalEffect(() => {
    if (!visible.value || shown.peek()) return;
    shown.value = true;
    capture('guest_hint_shown', { variant: variant() });
  });
  // Their first post is the hint having done its job.
  useSignalEffect(() => {
    if (shown.value && !dismissed.peek() && authoredHere.value) dismiss('posted');
  });
  if (!visible.value) return null;

  const label = TOOL_CATALOG.comment.label;
  const key = SHORTCUTS.comment;
  const steps = compactChrome.value
    ? [`Tap ${label}`, 'Tap anything on the page', 'Type and post. No account needed.']
    : [
        key ? `Press ${key} or click ${label}` : `Click ${label}`,
        'Click anything on the page',
        'Type and post. No account needed.',
      ];

  return (
    <div
      role="note"
      class={cn(
        geist.surface,
        'fixed left-1/2 -translate-x-1/2 z-2147483646 flex items-start gap-2 p-3 w-[min(340px,calc(100vw-32px))]',
        compactChrome.value ? 'bottom-[calc(env(safe-area-inset-bottom,0px)+4.5rem)]' : 'bottom-20',
      )}
    >
      {isReadonly.value ? (
        <p class="m-0 flex-1 text-ui text-(--ds-gray-1000)">This link is view-only: read the comments in Threads.</p>
      ) : (
        <div class="flex-1">
          <p class="m-0 text-ui font-semibold text-(--ds-gray-1000)">Leave feedback in three steps</p>
          <ol class="m-0 mt-1.5 flex list-none flex-col gap-1 p-0">
            {steps.map((step, i) => (
              <li key={step} class="flex items-baseline gap-2 text-ui text-(--ds-gray-1000)">
                <span class="w-4 shrink-0 text-meta tabular-nums text-(--ds-gray-900)">{i + 1}</span>
                {step}
              </li>
            ))}
          </ol>
        </div>
      )}
      <button
        type="button"
        aria-label="Dismiss"
        onClick={() => dismiss('closed')}
        class={cn(geist.ctlXs, geist.ctlIdle, 'shrink-0')}
      >
        <X size={14} strokeWidth={1.5} aria-hidden="true" />
      </button>
    </div>
  );
}
