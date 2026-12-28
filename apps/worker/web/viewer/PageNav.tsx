import { Tooltip } from '@ext/components/Tooltip';
import { GLYPH, geist } from '@ext/lib/geist';
import { glass } from '@ext/lib/glass';
import { cn } from '@marklayer/ui/cn';
import { useSignal } from '@preact/signals';
import { ChevronLeft, ChevronRight, PanelLeft } from 'lucide-preact';
import { useRef } from 'preact/hooks';
import { capture } from '../analytics';
import { parsePageInput } from '../doc-pages';
import { showInfoPanel, showPagesPanel } from '../ui-state';
import { compactChrome } from '../viewer-state';
import { useViewerFrame } from '../viewerFrame';
import { documentPages, goToPage, pageOnScreen, pagesPanelOpen } from './documentPages';
import { viewerLink } from './viewerLink';

/** Which page of a PDF is on screen, and the way to another. Nothing for a web page, an image or a one-page file. */
export function PageNav() {
  const {
    state: { iframeLoaded, renderFailed },
  } = useViewerFrame();
  const count = documentPages.value.length;
  if (!count || !iframeLoaded.value || renderFailed.value) return null;
  return <PageControl key={viewerLink.pages.value?.doc} count={count} />;
}

/** Opens the page thumbnails. Pressed only while they show: Details, open over their edge, gives it back. */
function ThumbnailsButton() {
  const open = pagesPanelOpen.value;
  return (
    <button
      type="button"
      aria-label="Page thumbnails"
      aria-pressed={open}
      onClick={() => {
        showInfoPanel.value = false;
        showPagesPanel.value = !open;
        capture('panel_toggled', { panel: 'pages', open: !open });
      }}
      class={cn(geist.ctl, open ? geist.ctlOn : geist.ctlIdle)}
    >
      <PanelLeft {...GLYPH} aria-hidden="true" />
      <Tooltip text="Page thumbnails" />
    </button>
  );
}

function PageControl({ count }: { count: number }) {
  const inputRef = useRef<HTMLInputElement>(null);
  /** What is being typed; null while the field just shows the current page. */
  const draft = useSignal<string | null>(null);

  const step = ({ delta, label }: { delta: 1 | -1; label: string }) => {
    const next = pageOnScreen.value + delta;
    const disabled = next < 1 || next > count;
    const Glyph = delta < 0 ? ChevronLeft : ChevronRight;
    return (
      <button
        type="button"
        aria-label={label}
        disabled={disabled}
        onClick={() => goToPage(next)}
        class={cn(geist.ctl, geist.ctlIdle, 'disabled:pointer-events-none disabled:opacity-40')}
      >
        <Glyph {...GLYPH} aria-hidden="true" />
        <Tooltip text={label} shortcut={delta < 0 ? '←' : '→'} disabled={disabled} />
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
          : // Beside the toolbar when the width the panels leave holds both (1120px), above it otherwise.
            'left-[calc(var(--ml-inset-left,0px)+1.25rem)] bottom-[clamp(1.25rem,(1120px-100vw+var(--ml-inset-left,0px)+var(--ml-inset-right,0px))*999,5rem)]',
        geist.surface,
        glass.font,
      )}
    >
      {!compactChrome.value && (
        <>
          <ThumbnailsButton />
          <div class={geist.sep} />
        </>
      )}
      {step({ delta: -1, label: 'Previous page' })}
      <form
        class="flex items-center gap-bond text-ui tabular-nums text-(--ds-gray-900)"
        onSubmit={(e) => {
          e.preventDefault();
          const next = parsePageInput({ text: draft.value ?? '', count });
          if (next !== null) goToPage(next);
          inputRef.current?.blur();
        }}
      >
        <input
          ref={inputRef}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          aria-label={`Page, of ${count}`}
          value={draft.value ?? String(pageOnScreen.value)}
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
