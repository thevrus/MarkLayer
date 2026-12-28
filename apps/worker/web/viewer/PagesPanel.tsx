import { cn } from '@marklayer/ui/cn';
import { useComputed, useSignalEffect } from '@preact/signals';
import { useRef } from 'preact/hooks';
import { DOC_COMMAND, type PageSpan } from '../../shared/frame-protocol';
import { PAGES_PANEL_WIDTH } from '../DockedPanel';
import { documentPages, goToPage, pageOnScreen, pagesPanelOpen } from './documentPages';
import { tellViewerFrame, viewerLink } from './viewerLink';

const PAGE_ATTR = 'data-thumb';

function PageThumb({ page, span }: { page: number; span: PageSpan }) {
  const current = useComputed(() => pageOnScreen.value === page).value;
  const src = useComputed(() => viewerLink.thumbs.value.get(page)).value;
  return (
    <button
      type="button"
      {...{ [PAGE_ATTR]: page }}
      aria-label={`Page ${page}`}
      aria-current={current ? 'page' : undefined}
      // One tab stop for the list, arrows inside it: hundreds of pages would bury everything after them.
      tabIndex={current ? 0 : -1}
      onClick={() => goToPage(page)}
      class="group flex w-full shrink-0 flex-col items-center gap-bond border-none bg-transparent p-0 cursor-pointer outline-none"
    >
      <span
        class={cn(
          'block w-full overflow-hidden rounded-sm bg-white outline-solid transition-[outline-color] duration-ml-fast',
          'group-focus-visible:outline-2 group-focus-visible:outline-(--ds-focus-color)',
          current
            ? 'outline-2 outline-(--ds-gray-1000)'
            : 'outline-1 outline-(--ds-gray-alpha-400) group-hover:outline-(--ds-gray-700)',
        )}
        style={{ aspectRatio: `${span.width} / ${span.height}` }}
      >
        {src && <img src={src} alt="" draggable={false} class="block h-full w-full" />}
      </span>
      <span
        class={cn('text-meta tabular-nums', current ? 'font-medium text-(--ds-gray-1000)' : 'text-(--ds-gray-900)')}
      >
        {page}
      </span>
    </button>
  );
}

function PageList() {
  const listRef = useRef<HTMLElement>(null);

  // Asks for the thumbnails near the visible part of the list, and drops the ones scrolled past.
  useSignalEffect(() => {
    const doc = viewerLink.pages.value?.doc;
    const list = listRef.current;
    if (!doc || !list) return;
    const near = new Set<number>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const { target, isIntersecting } of entries) {
          const page = Number(target.getAttribute(PAGE_ATTR));
          if (isIntersecting) near.add(page);
          else near.delete(page);
        }
        const have = viewerLink.thumbs.peek();
        const pages = [...near].filter((page) => !have.has(page)).sort((a, b) => a - b);
        tellViewerFrame({ type: DOC_COMMAND.thumbs, doc, pages });
      },
      { root: list, rootMargin: '50% 0px' },
    );
    for (const el of list.children) observer.observe(el);
    return () => {
      observer.disconnect();
      tellViewerFrame({ type: DOC_COMMAND.thumbs, doc, pages: [] });
    };
  });

  // Keeps the current page's thumbnail in view. By `scrollTop`, as `scrollIntoView` would move the stage too.
  useSignalEffect(() => {
    const list = listRef.current;
    const el = list?.children[pageOnScreen.value - 1];
    if (!list || !el) return;
    const box = list.getBoundingClientRect();
    const row = el.getBoundingClientRect();
    if (row.top >= box.top && row.bottom <= box.bottom) return;
    list.scrollTop += row.top - box.top - (box.height - row.height) / 2;
  });

  return (
    <nav
      ref={listRef}
      aria-label="Page thumbnails"
      onKeyDown={(e) => {
        const delta = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
        const next = pageOnScreen.peek() + delta;
        if (!delta) return;
        e.preventDefault();
        e.stopPropagation();
        const el = listRef.current?.children[next - 1];
        if (!(el instanceof HTMLElement)) return;
        goToPage(next);
        el.focus({ preventScroll: true });
      }}
      class="flex h-full flex-col gap-group overflow-y-auto overscroll-contain px-section py-panel"
    >
      {documentPages.value.map((span, i) => (
        <PageThumb key={i} page={i + 1} span={span} />
      ))}
    </nav>
  );
}

/** Every page of a PDF in miniature. In the frame's own row, so the page scales to fit beside it and nothing is covered. */
export function PagesPanel() {
  if (!pagesPanelOpen.value) return null;
  return (
    <aside
      class="sticky left-0 z-30 h-full shrink-0 border-r border-(--ds-gray-alpha-400) bg-(--ds-background-100)"
      style={{ width: PAGES_PANEL_WIDTH }}
    >
      <PageList key={viewerLink.pages.value?.doc} />
    </aside>
  );
}
