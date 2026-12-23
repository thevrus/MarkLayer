import { Tooltip as BaseTooltip } from '@base-ui/react/tooltip';
import { cn } from '@marklayer/ui/cn';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { geist } from '../lib/geist';
import { portalContainer } from '../lib/portal';

type Placement = 'top' | 'bottom';

const MODIFIER_GLYPHS = '⌘⇧⌥⌃';

/** How long a pointer must dwell before the hint line joins the label. Sweeping across the toolbar never reaches it. */
export const HINT_DWELL_MS = 600;

/**
 * A shortcut label as its parts: the leading modifier glyphs, then the key. Split
 * so the modifiers can carry their own optical size — `⇧H` and `⌘⇧Z` both come
 * through here, and the letter is always what remains after the run of modifiers.
 */
function ShortcutChip({ shortcut }: { shortcut: string }) {
  const chars = [...shortcut];
  const keyAt = chars.findIndex((c) => !MODIFIER_GLYPHS.includes(c));
  const modifiers = (keyAt === -1 ? chars : chars.slice(0, keyAt)).join('');
  const key = keyAt === -1 ? '' : chars.slice(keyAt).join('');
  return (
    <kbd class={geist.kbd}>
      {modifiers && <span class={geist.kbdModifier}>{modifiers}</span>}
      {key}
    </kbd>
  );
}

/**
 * Tooltip — render as a child of a `class="group …"` trigger; the trigger
 * itself is owned by the caller (e.g. a toolbar button), not by this
 * component, so it can't be wrapped in `Tooltip.Trigger` the usual Base UI
 * way. Instead this finds the trigger via the DOM (its own parent element),
 * drives `Tooltip.Root`'s `open` state from hover/focus listeners attached
 * there, and hands `Tooltip.Positioner` that element directly as its
 * `anchor` — the same virtual-anchor pattern already used by ContextMenu.tsx
 * for a Base UI popup that isn't opened from a `Trigger` element.
 */
export function Tooltip({
  text,
  shortcut,
  hint,
  placement = 'top',
  wrap = false,
  disabled = false,
}: {
  text: string;
  shortcut?: string;
  /** A second, plainer line for a control whose name doesn't explain it. Shown only after a dwell, never on keyboard focus. */
  hint?: string;
  placement?: Placement;
  /** Allow long descriptive text to wrap onto multiple lines (default: single-line). */
  wrap?: boolean;
  /** Hold the tooltip closed (e.g. while its trigger is being dragged) without unmounting it. */
  disabled?: boolean;
}) {
  const markerRef = useRef<HTMLSpanElement>(null);
  const anchorRef = useRef<Element | null>(null);
  const [open, setOpen] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [hintShown, setHintShown] = useState(false);
  const hintId = useId().replaceAll(':', '');

  useLayoutEffect(() => {
    const anchor = markerRef.current?.parentElement;
    if (!anchor) return;
    anchorRef.current = anchor;
    // The popup is `pointer-events-none` and never announced, so the hint rides on the trigger itself.
    const describedBy = anchor.getAttribute('aria-describedby');
    if (hint) anchor.setAttribute('aria-describedby', hintId);

    // Hover and focus are tracked separately so tabbing away from a
    // still-hovered trigger (or vice versa) doesn't close the tooltip early.
    const active = { hover: false, focus: false };
    const sync = () => {
      setOpen(active.hover || active.focus);
      setHovered(active.hover);
    };
    const onEnter = () => {
      active.hover = true;
      sync();
    };
    const onLeave = () => {
      active.hover = false;
      sync();
    };
    const onFocusIn = () => {
      active.focus = anchor.matches(':focus-visible');
      sync();
    };
    const onFocusEnd = () => {
      active.focus = false;
      sync();
    };
    const ctrl = new AbortController();
    anchor.addEventListener('mouseenter', onEnter, { signal: ctrl.signal });
    anchor.addEventListener('mouseleave', onLeave, { signal: ctrl.signal });
    // Keyboard focus only. Clicking a button focuses it too, and that focus
    // outlives the pointer — which left the tooltip pinned open after every tool
    // selection, long after the cursor had moved away.
    anchor.addEventListener('focusin', onFocusIn, { signal: ctrl.signal });
    // A pointer press ends keyboard mode, and `focusin` does not fire again for an
    // already-focused button — so tabbing to a control and then clicking it would
    // otherwise keep the hold set from the earlier keyboard focus.
    anchor.addEventListener('pointerdown', onFocusEnd, { signal: ctrl.signal });
    anchor.addEventListener('focusout', onFocusEnd, { signal: ctrl.signal });
    return () => {
      ctrl.abort();
      if (hint) {
        if (describedBy === null) anchor.removeAttribute('aria-describedby');
        else anchor.setAttribute('aria-describedby', describedBy);
      }
    };
  }, [hint, hintId]);

  // The hint is for a reader who stopped to look, so a dwell earns it and leaving resets it.
  useEffect(() => {
    if (!hint || !open || !hovered) return;
    const timer = setTimeout(() => setHintShown(true), HINT_DWELL_MS);
    return () => {
      clearTimeout(timer);
      setHintShown(false);
    };
  }, [hint, open, hovered]);

  const showHint = hintShown && hint !== undefined;

  return (
    <>
      {/* Zero-footprint marker — its only job is to expose the real trigger
          (its parent element) via the DOM, without adding any visible or
          layout-affecting wrapper around it. */}
      <span ref={markerRef} class="hidden" aria-hidden="true" />
      <BaseTooltip.Root open={open && !disabled} onOpenChange={setOpen}>
        <BaseTooltip.Portal container={portalContainer.value ?? undefined}>
          <BaseTooltip.Positioner
            anchor={anchorRef}
            positionMethod="fixed"
            side={placement}
            sideOffset={8}
            collisionPadding={8}
            className="z-2147483647 outline-none pointer-events-none"
          >
            <BaseTooltip.Popup
              id={hint ? hintId : undefined}
              className={cn(
                geist.surfaceSmall,
                'px-item py-item flex gap-item outline-none',
                showHint ? 'flex-col items-start gap-bond w-44 leading-snug' : 'items-center',
                // Opacity only, and only on something already on screen: no
                // scale, so the label never wobbles as it settles.
                'transition-opacity duration-ml-fast ease-out',
                'data-starting-style:opacity-0 data-ending-style:opacity-0',
                'data-instant:transition-none',
                !showHint && (wrap ? 'w-44 leading-snug' : 'whitespace-nowrap'),
              )}
            >
              <span class="flex items-center gap-item">
                <span class="text-meta text-(--ds-gray-1000) font-medium tracking-ui">{text}</span>
                {shortcut && <ShortcutChip shortcut={shortcut} />}
              </span>
              {showHint && <span class="text-meta text-(--ds-gray-900)">{hint}</span>}
            </BaseTooltip.Popup>
          </BaseTooltip.Positioner>
        </BaseTooltip.Portal>
      </BaseTooltip.Root>
    </>
  );
}
