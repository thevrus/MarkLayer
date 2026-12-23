import { SCROLL_PLANE_ATTR } from '@ext/lib/freeze';
import { pageScrollSource, scrollOffset } from '@ext/lib/scroller';
import { cn } from '@marklayer/ui/cn';
import { signal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { sameOriginWindow, useIframeOverlay } from './iframeOverlay';
import { viewerLink } from './viewer/viewerLink';
import { iframeScrollY } from './viewer-state';

/** Scrolled px the animation spans. Fixed rather than the page's height, so a page that grows needs no update. */
const SPAN = 1_000_000;

/** The framed page's scroll as an animation clock; null leaves marks to follow `iframeScrollY` alone. */
const pageTimeline = signal<ScrollTimeline | null>(null);

/**
 * The clock for the page now in the frame, keeping `current` while the page's scroller is the same.
 * `reported` is the scroll the frame's agent last sent, which knows scrollers this side can miss.
 */
export function timelineFor({
  win,
  current,
  reported,
}: {
  win: Window | null;
  current: ScrollTimeline | null;
  reported: number;
}): ScrollTimeline | null {
  if (!win || typeof ScrollTimeline === 'undefined') return null;
  const source = pageScrollSource(win.document);
  if (!source || source.scrollHeight > SPAN) return null;
  // Scrolled by something else, or by two things at once: this element's scroll is not the page's.
  if (source.scrollTop < 1 && reported >= 1) return null;
  if (Math.abs(scrollOffset(win).y - source.scrollTop) > 1) return null;
  return current?.source === source ? current : new ScrollTimeline({ source, axis: 'block' });
}

/** Puts the clock on whatever scrolls the page now; run on each word from the frame, as its scroller can turn up late. */
export function syncPageTimeline(frame: HTMLIFrameElement | null): void {
  pageTimeline.value = timelineFor({
    win: sameOriginWindow(frame),
    current: pageTimeline.peek(),
    reported: iframeScrollY.peek(),
  });
}

/** Ties the clock to the frame's life; `useFrameSession` keeps it current in between. */
export function usePageTimeline(frameRef: { current: HTMLIFrameElement | null }) {
  useIframeOverlay(frameRef, ({ frame }) => {
    syncPageTimeline(frame);
    return () => {
      pageTimeline.value = null;
    };
  });
}

/**
 * Moves `ref` by the page's live scroll on the compositor: `with` the page, or `against` it to cancel that out.
 * The page scrolls there before any script hears of it, so marks moved by script alone trail a fast scroll.
 * Marks still place themselves against `iframeScrollY`, so the returned style adds that back.
 */
function useLiveScroll(go: 'with' | 'against' | null) {
  const ref = useRef<HTMLDivElement>(null);
  const timeline = go ? pageTimeline.value : null;
  const sign = go === 'with' ? -1 : 1;
  useLayoutEffect(() => {
    if (!timeline || !go || !ref.current) return;
    const animation = ref.current.animate(
      { transform: ['translateY(0)', `translateY(${sign * SPAN}px)`] },
      { timeline, rangeStart: '0px', rangeEnd: `${SPAN}px`, fill: 'both' },
    );
    return () => animation.cancel();
  }, [timeline, go]);
  return {
    ref,
    [SCROLL_PLANE_ATTR]: '',
    style: { translate: timeline ? `0 ${-sign * iframeScrollY.value}px` : undefined },
  };
}

/** A layer that scrolls with the page. */
export function ScrollPlane({ class: cls, children }: { class?: string; children: ComponentChildren }) {
  const live = useLiveScroll('with');
  return (
    <div {...live} class={cn('absolute inset-0 pointer-events-none', cls)}>
      {children}
    </div>
  );
}

/** Planes are stacking contexts, so the marker in use has to lift its whole plane over the other layers. */
const LIFT = 'has-[[data-marker]:hover]:z-50 has-[[data-held]]:z-50';

/** One mark; `still` cancels the plane's scroll in place, since moving it to another parent would drop an open reply. */
function PlaneItem({ still, children }: { still: boolean; children: ComponentChildren }) {
  const live = useLiveScroll(still ? 'against' : null);
  return (
    <div {...live} class={still ? cn('absolute inset-0 pointer-events-none', LIFT) : 'contents'}>
      {children}
    </div>
  );
}

/** Ops drawn over the page: they scroll with it, except those holding still on screen (`viewerLink.held`). */
export function PlacedMarks<T>({
  items,
  jobId,
  render,
}: {
  items: readonly T[];
  jobId: (item: T) => string;
  render: (item: T, scrollY: number) => ComponentChildren;
}) {
  const held = viewerLink.held.value;
  return (
    <ScrollPlane class={LIFT}>
      {items.map((item) => {
        const id = jobId(item);
        const still = held?.ids.includes(id) ? held : null;
        return (
          <PlaneItem key={id} still={still !== null}>
            {render(item, still ? still.scrollY : iframeScrollY.value)}
          </PlaneItem>
        );
      })}
    </ScrollPlane>
  );
}
