import { cn } from '@marklayer/ui/cn';
import { announcement } from '../lib/announce';
import { geist } from '../lib/geist';
import { glass } from '../lib/glass';
import { Icon } from '../lib/icons';
import { pauseToast, resumeToast, toasts } from '../lib/toasts';

/** Where the stack sits — the viewer clears its own top bar, the rest hug the top edge. */
type Offset = 'top' | 'below-bar';

const ICONS = { success: 'check', error: 'alert', info: 'info' } as const;
const ICON_INK = {
  success: 'text-(--ds-green-700)',
  error: 'text-(--ds-red-700)',
  info: 'text-(--ds-gray-900)',
} as const;

/** A toast's own "Undo"-style action — `ctlIdle`'s ramp, sized for an inline row rather than a panel. */
const ACTION_BTN = cn(
  geist.ctlIdle,
  'inline-flex items-center h-6 shrink-0 px-item -mr-bond rounded-md',
  'text-meta font-medium outline-none transition-[background-color,color] duration-ml-fast ease-out',
  'focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-(--ds-focus-color)',
);

/**
 * Notifications. One card per message: the status lives in a glyph, not in the
 * colour of the words — coloured body text was both harder to read and the
 * loudest thing on screen for a line as small as "URL copied".
 */
export function Toasts({ offset = 'top' }: { offset?: Offset }) {
  return (
    <>
      {/* Mounted for the page's life: a region that appears with its text in it is not read out. */}
      <div role="status" aria-live="polite" aria-atomic="true" class="sr-only">
        {announcement}
      </div>
      {toasts.value.length > 0 && (
        <div
          class={cn(
            'fixed left-1/2 -translate-x-1/2 z-2147483647 flex flex-col gap-item items-center',
            offset === 'below-bar' ? 'top-16' : 'top-5',
          )}
        >
          {toasts.value.map((t) => {
            const kind = t.type ?? 'info';
            return (
              <div
                key={t.id}
                onMouseEnter={() => pauseToast(t.id)}
                onMouseLeave={() => resumeToast(t.id)}
                onFocus={() => pauseToast(t.id)}
                onBlur={() => resumeToast(t.id)}
                class={cn(
                  geist.surfaceSmall,
                  glass.font,
                  'flex items-center gap-item h-9 px-group rounded-lg',
                  'text-ui font-medium text-(--ds-gray-1000) whitespace-nowrap',
                  'animate-ml-drop-in',
                )}
              >
                <span class={cn('inline-flex shrink-0', ICON_INK[kind])}>
                  <Icon name={ICONS[kind]} size={14} strokeWidth={1.5} />
                </span>
                {t.message}
                {t.action && (
                  <button type="button" class={ACTION_BTN} onClick={t.action.onClick}>
                    {t.action.label}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
