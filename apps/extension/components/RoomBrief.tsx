import { currentBrief, MAX_BRIEF_TEXT } from '@marklayer/types/ops';
import { cn } from '@marklayer/ui/cn';
import { computed, signal, useSignal } from '@preact/signals';
import { ChevronDown, ChevronUp, ClipboardList, Pencil } from 'lucide-preact';
import { nanoid } from 'nanoid';
import { track } from '../lib/analytics';
import { secondaryBtn, submitBtn } from '../lib/buttons';
import { geist } from '../lib/geist';
import { signedBy } from '../lib/identity';
import { operations, pushOp } from '../lib/ops';
import { color, lineWidth } from '../lib/prefs';
import { canWrite } from '../lib/session-rights';
import { lsGet, lsSet, onHydrate } from '../lib/storage';
import { MentionText } from './MentionText';

export const brief = computed(() => currentBrief(operations.value));

/** Open from a host's menu to write the first brief; the card itself offers Edit once one exists. */
export const briefEditing = signal(false);

/** Per viewer and per version, so a rewritten brief opens again for someone who hid the last one. */
const HIDDEN_KEY = 'ml-brief-hidden';
const hiddenId = signal<string | null>(null);
onHydrate(() => {
  hiddenId.value = lsGet(HIDDEN_KEY);
});

function BriefEditor({ initial }: { initial: string }) {
  const text = useSignal(initial);
  const save = (e: SubmitEvent) => {
    e.preventDefault();
    const next = text.value.trim();
    if (next !== initial.trim()) {
      pushOp({
        id: nanoid(),
        tool: 'brief',
        text: next,
        color: color.value,
        lineWidth: lineWidth.value,
        ts: Date.now(),
        ...signedBy(),
      });
      track(next ? 'room_brief_saved' : 'room_brief_cleared', { length: next.length });
    }
    briefEditing.value = false;
  };
  return (
    <form onSubmit={save} class="flex flex-col gap-item">
      <textarea
        aria-label="Brief for reviewers"
        maxLength={MAX_BRIEF_TEXT}
        rows={5}
        placeholder="What should reviewers check? Links, who reviews what…"
        value={text.value}
        onInput={(e) => (text.value = e.currentTarget.value)}
        class={cn(geist.field, geist.input, 'w-full resize-y p-group text-ui leading-snug')}
      />
      <div class="flex items-center gap-item">
        <span class="text-meta tabular-nums text-(--ds-gray-900)">
          {text.value.length}/{MAX_BRIEF_TEXT}
        </span>
        <button
          type="button"
          onClick={() => (briefEditing.value = false)}
          class={cn(secondaryBtn, 'ml-auto h-7 px-group')}
        >
          Cancel
        </button>
        <button type="submit" class={cn(submitBtn, 'h-7 px-group')}>
          Save
        </button>
      </div>
    </form>
  );
}

/**
 * The owner's note to reviewers, over the page for everyone who opens the room.
 * Hiding collapses it to a pill for this viewer; the host positions it.
 */
export function RoomBrief({ class: position }: { class?: string }) {
  const current = brief.value;
  const editing = briefEditing.value && canWrite.value;
  if (!current && !editing) return null;
  const viewing = current !== null && !editing;
  const hidden = viewing && hiddenId.value === current.id;
  const setHidden = (next: boolean) => {
    if (!current) return;
    hiddenId.value = next ? current.id : null;
    lsSet(HIDDEN_KEY, hiddenId.value);
    track(next ? 'room_brief_hidden' : 'room_brief_shown');
  };

  if (hidden) {
    return (
      <button
        type="button"
        onClick={() => setHidden(false)}
        class={cn(
          geist.surface,
          'fixed z-2147483645 flex items-center gap-item px-group h-8 text-ui font-medium',
          position,
        )}
      >
        <ClipboardList size={14} strokeWidth={1.5} aria-hidden="true" />
        Brief
        <ChevronDown size={14} strokeWidth={1.5} aria-hidden="true" />
      </button>
    );
  }

  return (
    <section
      aria-label="Brief for reviewers"
      class={cn(geist.surface, 'fixed z-2147483645 w-[min(360px,calc(100vw-32px))] p-panel', position)}
    >
      <div class="flex items-center gap-bond">
        <ClipboardList size={14} strokeWidth={1.5} aria-hidden="true" class="text-(--ds-gray-900)" />
        <p class="m-0 flex-1 text-ui font-semibold text-(--ds-gray-1000)">Brief for reviewers</p>
        {viewing && canWrite.value && (
          <button
            type="button"
            aria-label="Edit the brief"
            title="Edit"
            onClick={() => (briefEditing.value = true)}
            class={cn(geist.ctlXs, geist.ctlIdle)}
          >
            <Pencil size={13} strokeWidth={1.5} aria-hidden="true" />
          </button>
        )}
        {viewing && (
          <button
            type="button"
            aria-label="Hide the brief"
            title="Hide"
            onClick={() => setHidden(true)}
            class={cn(geist.ctlXs, geist.ctlIdle)}
          >
            <ChevronUp size={14} strokeWidth={1.5} aria-hidden="true" />
          </button>
        )}
      </div>
      <div class="mt-item">
        {editing ? (
          <BriefEditor initial={current?.text ?? ''} />
        ) : (
          <p class="m-0 max-h-60 overflow-y-auto whitespace-pre-wrap break-words text-ui leading-snug text-(--ds-gray-1000)">
            {current && <MentionText text={current.text} />}
          </p>
        )}
      </div>
    </section>
  );
}
