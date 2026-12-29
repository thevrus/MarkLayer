import { pointerSampler } from '@ext/lib/pointer';
import { activeTool, isDrawingTool } from '@ext/lib/tool-state';
import type { SelectionRect } from '@marklayer/types/ops';
import { cn } from '@marklayer/ui/cn';
import { useSignal, useSignalEffect } from '@preact/signals';
import { lazy, Suspense } from 'preact/compat';
import { useEffect, useRef } from 'preact/hooks';
import { DEMO_ROOM } from '../../shared/demo-room';
import { FRAME_MESSAGE, onFrameMessage } from '../../shared/frame-protocol';
import { canEmbedRoom, embedInView } from './landing-state';

const POSTER_ALT =
  'MarkLayer open on the Wikipedia article for Web annotation. The opening sentence is highlighted in pink, an arrow is drawn from the text toward the language switcher, and a numbered comment pin sits on the title. The MarkLayer toolbar floats over the page and the share bar shows one other person online.';

// Its thread card brings Base UI, which the hero must not wait on.
const DemoCrew = lazy(() => import('./DemoCrew').then((m) => ({ default: m.DemoCrew })));

/** Most failed loads are a passing hiccup, so the room is tried again behind the poster, further apart each time. */
const RETRY_MS = [4_000, 15_000, 60_000];

/**
 * The shared public board, embedded where the screenshot used to be: the real
 * viewer on the real Wikipedia page, so a visitor draws with the actual product
 * and sees everyone else who is on the landing page doing the same. The
 * screenshot stays as the poster until the page inside has painted.
 */
export function DemoWindow() {
  const box = useRef<HTMLDivElement>(null);
  const dock = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const live = useSignal(false);
  const ready = useSignal(false);
  const quote = useSignal<SelectionRect[]>([]);
  /** Failed loads so far; keys the frame, so each retry is a fresh one. */
  const failures = useSignal(0);
  /** The frame is down after a failure, with the poster in its place. */
  const down = useSignal(false);

  // The window stands in the first screen, so being visible is not interest: the room
  // mounts on the first scroll that shows half of it, or when the pointer goes in.
  useEffect(() => {
    const el = box.current;
    if (!canEmbedRoom() || !el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.intersectionRatio >= 0.5)) return;
        live.value = true;
        io.disconnect();
      },
      { threshold: 0.5 },
    );
    const arm = () => io.observe(el);
    window.addEventListener('scroll', arm, { once: true, passive: true });
    return () => {
      window.removeEventListener('scroll', arm);
      io.disconnect();
    };
  }, [live]);

  // The room docks its toolbar along the window's bottom edge, so that strip is what is watched.
  useSignalEffect(() => {
    const el = dock.current;
    if (!live.value || down.value || !el) return;
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) embedInView.value = e.isIntersecting;
    });
    io.observe(el);
    return () => {
      io.disconnect();
      embedInView.value = false;
    };
  });

  // The landing's own overlays cover the whole document while a tool is held,
  // so the frame would never see the pointer. Once the room's toolbar is the one
  // on screen, crossing into the window drops the page's tool and the overlays go
  // inert with it. Before that the page's toolbar floats over this window, and
  // dropping the tool would take it away on the way up from picking it.
  useEffect(() => {
    if (!canEmbedRoom()) return;
    // One rect read per frame, not per event — each forces layout on an idle page.
    let sampler: ReturnType<typeof pointerSampler> | null = null;
    const test = (x: number, y: number) => {
      const r = box.current?.getBoundingClientRect();
      if (!r || x < r.left || x > r.right || y < r.top || y > r.bottom) return;
      if (isDrawingTool(activeTool.peek())) activeTool.value = 'navigate';
      else live.value = true;
    };
    const onMove = (e: PointerEvent) => {
      const drawing = isDrawingTool(activeTool.peek());
      if (drawing ? !embedInView.peek() : live.peek()) return;
      sampler ??= pointerSampler({ event: e, onFrame: test });
      sampler.sample(e);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      sampler?.cancel();
    };
  }, [live]);

  // `load` fires for the app shell, long before the page under review is on
  // screen; the room says when it has revealed one, or that it could not.
  useSignalEffect(() => {
    return onFrameMessage({
      frames: () => [frame.current],
      // The demo frames the viewer itself, not a proxied page.
      origin: location.origin,
      handler: ({ message }) => {
        if (message.type === FRAME_MESSAGE.ready) ready.value = true;
        else if (message.type === FRAME_MESSAGE.demoQuote) quote.value = message.rects;
        else if (message.type === FRAME_MESSAGE.demoFailed) {
          ready.value = false;
          quote.value = [];
          down.value = true;
        }
      },
    });
  });

  useSignalEffect(() => {
    if (!down.value) return;
    const delay = RETRY_MS[failures.peek()];
    if (delay === undefined) return;
    const timer = setTimeout(() => {
      failures.value++;
      down.value = false;
    }, delay);
    return () => clearTimeout(timer);
  });

  return (
    <div ref={box} class="relative min-h-0 flex-1 bg-white">
      <div ref={dock} class="pointer-events-none absolute inset-x-0 bottom-0 h-16" aria-hidden="true" />
      <picture>
        {/* A phone gets the marked-up lines at reading size; the whole screen shrunk to fit was a smudge. */}
        <source media="(max-width: 639px)" srcset="/product-review-wikipedia-phone.webp" width={546} height={390} />
        <img
          src="/product-review-wikipedia.webp"
          srcSet="/product-review-wikipedia-sm.webp 800w, /product-review-wikipedia.webp 1440w"
          sizes="(max-width: 1100px) 92vw, 1170px"
          width={1440}
          height={900}
          alt={ready.value ? '' : POSTER_ALT}
          aria-hidden={ready.value}
          decoding="async"
          class="absolute inset-0 block h-full w-full object-cover object-top"
        />
      </picture>
      {live.value && !down.value && (
        <iframe
          key={failures.value}
          ref={frame}
          // `still`: the page inside does not scroll, so a wheel over the window
          // moves this page. Two scrollers nested in one screen was confusing.
          src={`/s/${DEMO_ROOM.id}?still=1`}
          title="Live MarkLayer board on the Wikipedia article for Web annotation. Draw on it; everyone on this page sees it."
          class={cn(
            'absolute inset-0 h-full w-full border-0 bg-transparent transition-opacity duration-ml-slow',
            ready.value ? 'opacity-100' : 'opacity-0',
          )}
        />
      )}
      <Suspense fallback={null}>
        <DemoCrew quote={quote} />
      </Suspense>
    </div>
  );
}
