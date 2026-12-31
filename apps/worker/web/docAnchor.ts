import type { PageAnchor } from '@marklayer/types/ops';

/**
 * A PDF or an image is framed by our own viewer page, which lays every page out
 * in normal flow as an element boxed exactly to the page and tagged with its
 * 1-based number — an image being a document of one page. That tag is the whole
 * contract: it is what lets a point become a page-relative fraction, and a
 * fraction become a point again at any zoom.
 *
 * Namespaced because it doubles as "we paginated this ourselves": a bare
 * `data-page` is common enough on the open web (pagination, carousels) that an
 * ordinary proxied page would flip every capture onto the page anchor model.
 */
export const DOC_PAGE_ATTR = 'data-ml-page';
const PAGE_SELECTOR = `[${DOC_PAGE_ATTR}]`;

/**
 * One page's box. Floored to whole pixels: the host turns a click into a fraction of this box via
 * getBoundingClientRect(), so it has to be the box the content actually paints into.
 */
export function createDocPage({
  page,
  width,
  height,
}: {
  page: number;
  width: number;
  height: number;
}): HTMLDivElement {
  const box = document.createElement('div');
  box.className = 'doc-page';
  box.setAttribute(DOC_PAGE_ATTR, String(page));
  box.style.width = `${Math.floor(width)}px`;
  box.style.height = `${Math.floor(height)}px`;
  return box;
}

export function isPagedDocument(doc: Document | null | undefined): boolean {
  return Boolean(doc?.querySelector(PAGE_SELECTOR));
}

/** Only ever called on elements the selector already matched, so the attribute
 *  is present; a non-positive number is the one thing left to reject. */
function pageNumber(el: Element): number | undefined {
  const n = Number.parseInt(el.getAttribute(DOC_PAGE_ATTR) ?? '', 10);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

/**
 * The page under a client point, falling back to the vertically nearest one so
 * a mark dropped in the gutter beside or between pages still anchors somewhere
 * sane rather than not at all.
 */
function pageAt({ doc, clientX, clientY }: { doc: Document; clientX: number; clientY: number }): Element | undefined {
  const hit = doc.elementFromPoint(clientX, clientY)?.closest(PAGE_SELECTOR);
  if (hit) return hit;

  let best: { el: Element; gap: number } | undefined;
  for (const el of doc.querySelectorAll(PAGE_SELECTOR)) {
    const r = el.getBoundingClientRect();
    const gap = clientY < r.top ? r.top - clientY : clientY > r.bottom ? clientY - r.bottom : 0;
    if (!best || gap < best.gap) best = { el, gap };
  }
  return best?.el;
}

/** A page's box: in client px where a point is being placed, in document px from `measurePages`. */
export interface PageBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Both directions of the anchor, kept clear of the DOM so the arithmetic that
 * silently misplaces every mark when it is wrong — the scroll offset's sign, the
 * normalisation — is testable on plain numbers.
 */
export function toPageFraction({ box, clientX, clientY }: { box: PageBox; clientX: number; clientY: number }) {
  return { x: (clientX - box.left) / box.width, y: (clientY - box.top) / box.height };
}

export function fromPageFraction({ box, anchor }: { box: PageBox; anchor: PageAnchor }) {
  return { x: box.left + anchor.x * box.width, y: box.top + anchor.y * box.height };
}

/**
 * Every page box in a paginated document, by page number, in document px. Measured rather than
 * recomputed from the viewer's fit-to-width rule, so it matches what the reader sees, gutters
 * and floored page sizes included.
 */
export function measurePages(doc: Document): Map<number, PageBox> {
  const win = doc.defaultView;
  const pages = new Map<number, PageBox>();
  for (const el of doc.querySelectorAll(PAGE_SELECTOR)) {
    const page = pageNumber(el);
    const r = el.getBoundingClientRect();
    if (page === undefined || r.width === 0 || r.height === 0) continue;
    pages.set(page, {
      left: r.left + (win?.scrollX ?? 0),
      top: r.top + (win?.scrollY ?? 0),
      width: r.width,
      height: r.height,
    });
  }
  return pages;
}

/** Bind a point in the framed document's space to the page under it. */
export function capturePageAnchor({
  frame,
  x,
  y,
}: {
  frame: HTMLIFrameElement | null;
  x: number;
  y: number;
}): PageAnchor | undefined {
  const doc = frame?.contentDocument;
  return doc ? capturePageAnchorIn({ doc, x, y }) : undefined;
}

/** `capturePageAnchor` from inside the document: the frame agent's side of it. */
export function capturePageAnchorIn({ doc, x, y }: { doc: Document; x: number; y: number }): PageAnchor | undefined {
  const win = doc.defaultView;
  if (!win) return undefined;
  const clientX = x - win.scrollX;
  const clientY = y - win.scrollY;
  const el = pageAt({ doc, clientX, clientY });
  if (!el) return undefined;
  const page = pageNumber(el);
  if (page === undefined) return undefined;

  const r = el.getBoundingClientRect();
  if (r.width === 0 || r.height === 0) return undefined;
  return { page, ...toPageFraction({ box: r, clientX, clientY }) };
}

/** Project a stored anchor back into the framed document's current space. */
export function resolvePageAnchor({
  doc,
  anchor,
}: {
  doc: Document;
  anchor: PageAnchor;
}): { x: number; y: number } | undefined {
  const win = doc.defaultView;
  if (!win) return undefined;

  const el = doc.querySelector(`[${DOC_PAGE_ATTR}="${anchor.page}"]`);
  if (!el) return undefined;
  const r = el.getBoundingClientRect();
  if (r.width === 0 || r.height === 0) return undefined;
  const p = fromPageFraction({ box: r, anchor });
  return { x: p.x + win.scrollX, y: p.y + win.scrollY };
}
