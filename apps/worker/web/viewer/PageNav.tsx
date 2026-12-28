import { Tooltip } from '@ext/components/Tooltip';
import { GLYPH, geist } from '@ext/lib/geist';
import { glass } from '@ext/lib/glass';
import { cn } from '@marklayer/ui/cn';
import { useComputed, useSignal } from '@preact/signals';
import { ChevronLeft, ChevronRight } from 'lucide-preact';
import { useRef } from 'preact/hooks';
import { AGENT_COMMAND, type PageSpan, tellFrameAgent } from '../../shared/frame-protocol';
import { currentPage, pageScrollTop, parsePageInput } from '../doc-pages';
import { compactChrome, iframeScrollY } from '../viewer-state';
import { useViewerFrame } from '../viewerFrame';
import { viewerLink } from './viewerLink';

/** Which page of a PDF is on screen, and the way to another. Nothing for a web page, an image or a one-page file. */
export function PageNav() {
  const {
    state: { iframeLoaded, renderFailed },
  } = useViewerFrame();
  const pages = viewerLink.pages.value;
  if (!pages || pages.spans.length < 2 || !iframeLoaded.value || renderFailed.value) return null;
  // Keyed so another document starts from its own first page, not from a jump made in the last one.
  return <PageControl key={pages.doc} pages={pages.spans} />;
}

function PageControl({ pages }: { pages: PageSpan[] }) {
  const {
    meta: { frameRef },
  } = useViewerFrame();
  const inputRef = useRef<HTMLInputElement>(null);
  /** What is being typed; null while the field just shows the current page. */
  const draft = useSignal<string | null>(null);
  const target = useSignal<number | null>(null);
  const page = useComputed(() =>
    currentPage({
      pages: viewerLink.pages.value?.spans ?? [],
      scrollY: iframeScrollY.value,
      viewHeight: viewerLink.viewport.value?.height ?? window.innerHeight,
      target: target.value,
    }),
  );
  const count = pages.length;

  const goTo = (next: number) => {
    const top = pageScrollTop({ pages, page: next });
    if (top === null) return;
    target.value = next;
    // Never smooth: gliding past pages renders each one, and a rendered page is kept for good.
    tellFrameAgent({ frame: frameRef.current, command: { type: AGENT_COMMAND.scrollTo, top, smooth: false } });
  };

  const step = ({ delta, label }: { delta: 1 | -1; label: string }) => {
    const next = page.value + delta;
    const disabled = next < 1 || next > count;
    const Glyph = delta < 0 ? ChevronLeft : ChevronRight;
    return (
      <button
        type="button"
        aria-label={label}
        disabled={disabled}
        onClick={() => goTo(next)}
        class={cn(geist.ctl, geist.ctlIdle, 'disabled:pointer-events-none disabled:opacity-40')}
      >
        <Glyph {...GLYPH} aria-hidden="true" />
        <Tooltip text={label} disabled={disabled} />
      </button>
    );
  };

  return (
    <nav
      aria-label="Document pages"
      class={cn(
        'fixed z-2147483646 flex items-center gap-bond p-bond select-none',
        compactChrome.value
          ? 'right-3 bottom-[calc(env(safe-area-inset-bottom,0px)+4.5rem)]'
          : // Beside the toolbar where there is room for both, above it where there is not.
            'left-[calc(var(--ml-inset-left,0px)+1.25rem)] bottom-20 xl:bottom-5',
        geist.surface,
        glass.font,
      )}
    >
      {step({ delta: -1, label: 'Previous page' })}
      <form
        class="flex items-center gap-bond text-ui tabular-nums text-(--ds-gray-900)"
        onSubmit={(e) => {
          e.preventDefault();
          const next = parsePageInput({ text: draft.value ?? '', count });
          if (next !== null) goTo(next);
          inputRef.current?.blur();
        }}
      >
        <input
          ref={inputRef}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          aria-label={`Page, of ${count}`}
          value={draft.value ?? String(page.value)}
          onFocus={(e) => e.currentTarget.select()}
          onInput={(e) => {
            draft.value = e.currentTarget.value;
          }}
          onBlur={() => {
            draft.value = null;
          }}
          style={{ width: `calc(${String(count).length}ch + 1rem)` }}
          class={cn(geist.input, 'h-7 rounded-md bg-(--ds-gray-alpha-100) text-center tabular-nums')}
        />
        <span class="whitespace-nowrap">/ {count}</span>
      </form>
      {step({ delta: 1, label: 'Next page' })}
    </nav>
  );
}
