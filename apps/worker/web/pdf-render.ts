// The PDF half of the document viewer, loaded on demand so a page that turns
// out to be an image never pays for pdf.js. Plain TS, no framework: the host
// app (Viewer.tsx) attaches a native `scroll` listener to this page's own
// window and reads `window.scrollY`, so pages must sit in normal document
// flow and scroll the real document — no virtual scroller, no inner
// overflow container.

import type { PageViewport, PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import { GlobalWorkerOptions, getDocument, TextLayer } from 'pdfjs-dist';
import { DOC_PAGE_ATTR } from './docAnchor';

// Vite only rewrites this exact `new URL(literal, import.meta.url)` shape.
GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).href;

interface PageEntry {
  page: PDFPageProxy;
  viewport: PageViewport;
  container: HTMLDivElement;
  painted: boolean;
}

/** The page's CSS box. Floored, so the container, the canvas and the text
 *  layer's own 1px rounding all land on the same integer. */
function cssBox(viewport: PageViewport) {
  return { widthPx: Math.floor(viewport.width), heightPx: Math.floor(viewport.height) };
}

/** The container's border-box must equal the PDF page box exactly — the host
 * converts a click to a page-relative fraction via getBoundingClientRect(). */
function createPageContainer({ pageNumber, viewport }: { pageNumber: number; viewport: PageViewport }): HTMLDivElement {
  const { widthPx, heightPx } = cssBox(viewport);
  const container = document.createElement('div');
  container.className = 'doc-page';
  container.setAttribute(DOC_PAGE_ATTR, String(pageNumber));
  container.style.width = `${widthPx}px`;
  container.style.height = `${heightPx}px`;
  // TextLayer sizes its own box as `round(down, var(--total-scale-factor) * Npx,
  // var(--scale-round-x))`. Those are the embedder's to define (pdf_viewer.css
  // does not); left undefined the declaration is invalid and the layer
  // collapses. Rounding to 1px reproduces the `Math.floor` used for the canvas.
  container.style.setProperty('--total-scale-factor', String(viewport.scale));
  container.style.setProperty('--scale-round-x', '1px');
  container.style.setProperty('--scale-round-y', '1px');
  return container;
}

async function paintPage(entry: PageEntry): Promise<void> {
  if (entry.painted) return;
  entry.painted = true;

  const { page, viewport, container } = entry;
  const { widthPx, heightPx } = cssBox(viewport);
  // Backing store scaled by DPR for crispness; layout (CSS) size stays at the
  // fit-to-width viewport size so the container/canvas/text-layer all agree.
  // Capped: pages are fit to the full window width and never repainted away, so
  // an uncapped ratio on a 3x display costs ~70MB of backing store per page.
  const outputScale = Math.min(window.devicePixelRatio || 1, 2);
  const canvas = document.createElement('canvas');
  canvas.width = Math.floor(viewport.width * outputScale);
  canvas.height = Math.floor(viewport.height * outputScale);
  canvas.style.width = `${widthPx}px`;
  canvas.style.height = `${heightPx}px`;
  container.appendChild(canvas);

  await page.render({ canvas, transform: [outputScale, 0, 0, outputScale, 0, 0], viewport }).promise;

  // Selectable text on top of the canvas, for the host's text-selection tool.
  // Rendered while detached: the host runs a subtree MutationObserver on this
  // document, and a text page is thousands of spans — appending once costs it
  // one record instead of one per span.
  const textLayerRoot = document.createElement('div');
  textLayerRoot.className = 'textLayer';
  const textLayer = new TextLayer({
    textContentSource: page.streamTextContent(),
    container: textLayerRoot,
    viewport,
  });
  await textLayer.render();
  container.appendChild(textLayerRoot);
}

async function loadPages({ pdf, root }: { pdf: PDFDocumentProxy; root: HTMLElement }): Promise<PageEntry[]> {
  // Sized up front, all at once, so total scroll height is correct from the
  // first frame and never shifts as pages are lazily painted. The `getPage`
  // calls are worker round-trips, so they go out together rather than in
  // series — nothing paints until the last one lands.
  const layoutWidth = document.documentElement.clientWidth;
  const pages = await Promise.all(Array.from({ length: pdf.numPages }, (_, i) => pdf.getPage(i + 1)));
  return pages.map((page, i) => {
    const unscaledViewport = page.getViewport({ scale: 1 });
    const scale = layoutWidth / unscaledViewport.width;
    const viewport = page.getViewport({ scale });
    const container = createPageContainer({ pageNumber: i + 1, viewport });
    root.appendChild(container);
    return { page, viewport, container, painted: false };
  });
}

/** How long scrolling must bring no page near or take one away before the near ones are painted. */
const SETTLE_MS = 100;

function observeForLazyPaint(entries: PageEntry[]): void {
  const byContainer = new Map<Element, PageEntry>(entries.map((entry) => [entry.container, entry]));
  const near = new Set<PageEntry>();
  let settle: number | undefined;
  const paintNear = () => {
    for (const entry of near) {
      // Painted pages are left in place — they are never torn down again,
      // since annotation anchoring depends on the containers staying put. So
      // stop watching one: every later crossing would re-enter and return.
      observer.unobserve(entry.container);
      paintPage(entry).catch((error: unknown) => {
        console.error('failed to render PDF page', error);
      });
    }
    near.clear();
  };
  const observer = new IntersectionObserver(
    (observedEntries) => {
      for (const { target, isIntersecting } of observedEntries) {
        const entry = byContainer.get(target);
        if (!entry) continue;
        if (isIntersecting) near.add(entry);
        else near.delete(entry);
      }
      // A held arrow key passes dozens of pages a second, and each one painted is ~40MB kept for good.
      window.clearTimeout(settle);
      settle = window.setTimeout(paintNear, SETTLE_MS);
    },
    { rootMargin: '200% 0px' },
  );
  for (const entry of entries) observer.observe(entry.container);
}

/** Shared with the annotated-file export, so pdf.js is configured in one place. */
export function loadPdf(bytes: ArrayBuffer): Promise<PDFDocumentProxy> {
  return getDocument({ data: bytes }).promise;
}

/** Twice the width the page list shows one at, for a dense screen. */
const THUMB_WIDTH = 240;

/** Draws one page in miniature, as a data URL: a blob URL would die with this frame. */
export type RenderThumb = (page: number) => Promise<string | null>;

function thumbRenderer(entries: PageEntry[]): RenderThumb {
  return async (pageNumber) => {
    const page = entries[pageNumber - 1]?.page;
    if (!page) return null;
    const viewport = page.getViewport({ scale: THUMB_WIDTH / page.getViewport({ scale: 1 }).width });
    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    await page.render({ canvas, viewport }).promise;
    const src = canvas.toDataURL('image/jpeg', 0.8);
    canvas.width = 0;
    // Drops the decoded page, or scrolling the list would keep every one of them.
    page.cleanup();
    return src;
  };
}

export async function renderPdf({ bytes, root }: { bytes: ArrayBuffer; root: HTMLElement }): Promise<RenderThumb> {
  const pdf = await loadPdf(bytes);

  const entries = await loadPages({ pdf, root });
  const firstEntry = entries[0];
  if (!firstEntry) throw new Error('PDF has no pages.');

  // Resizing the window does not re-fit pages in this version — pages keep
  // the width computed at load time. Not required for v1.
  observeForLazyPaint(entries);
  await paintPage(firstEntry);
  return thumbRenderer(entries);
}
