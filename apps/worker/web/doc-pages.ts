import type { PageSpan } from '../shared/frame-protocol';

/** How far a jump scrolls to put `page` (1-based) at the top of the frame, half the gap between pages above it. */
export function pageScrollTop({ pages, page }: { pages: PageSpan[]; page: number }): number | null {
  const [first, second] = pages;
  const span = pages[page - 1];
  if (!span) return null;
  const gap = first && second ? second.top - (first.top + first.height) : 0;
  return Math.max(0, span.top - gap / 2);
}

/** What was typed into the page field, held to the document; null when it is not a page number. */
export function parsePageInput({ text, count }: { text: string; count: number }): number | null {
  const trimmed = text.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  return Math.min(count, Math.max(1, Number(trimmed)));
}

/**
 * The page being read (1-based): the first with at least half of what the frame could show of it still to read.
 * `target`, the page last jumped to, wins while that much of it is on screen, because near the end
 * several short pages share the frame and none of them can reach its top.
 */
export function currentPage({
  pages,
  scrollY,
  viewHeight,
  target,
}: {
  pages: PageSpan[];
  scrollY: number;
  viewHeight: number;
  target: number | null;
}): number {
  const viewEnd = scrollY + viewHeight;
  const half = ({ height }: PageSpan) => Math.min(height, viewHeight) / 2;

  if (target !== null) {
    const jumped = pages[target - 1];
    if (jumped) {
      const shown = Math.min(jumped.top + jumped.height, viewEnd) - Math.max(jumped.top, scrollY);
      if (shown >= half(jumped)) return target;
    }
  }

  const last = pages.at(-1);
  if (last && scrollY > 0 && viewEnd >= last.top + last.height) return pages.length;
  return pages.findIndex((span) => span.top + span.height - scrollY >= half(span)) + 1;
}
