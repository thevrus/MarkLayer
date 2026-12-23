/**
 * The element that scrolls a page when its document does not.
 *
 * Annotations live in "document" coordinates: viewport position plus scroll
 * offset. That assumed the document is what scrolls. A page built as an app
 * shell — `html, body { height: 100% }` and one `overflow: auto` container
 * holding everything — never moves `window.scrollY`, so every mark was stored
 * at its viewport position and drawn there forever: the content scrolled out
 * from under the drawings while they stayed put. Resolving the page's real
 * scroller once and folding its offset into every read fixes both the stored
 * coordinate and the render in one place.
 *
 * Detection is by shape, not by name: the scroller is the scrollable element
 * that covers most of the viewport. Seeded from a scan at attach time (the
 * layout may still be settling, so it is cheap and may find nothing) and then
 * corrected from live `scroll` events — a capture-phase listener sees the
 * target of an element scroll, which never bubbles to `window`.
 *
 * `toDoc` and `toClient` are the one conversion between the two spaces.
 */
const SCROLLERS = new WeakMap<Document, Element>();

/** A same-origin iframe's window; null for anything else, a cross-origin frame included. */
function frameWindow(el: Element): Window | null {
  const Frame = el.ownerDocument.defaultView?.HTMLIFrameElement;
  if (!Frame || !(el instanceof Frame) || !el.contentDocument) return null;
  return el.contentWindow;
}

/** Covers most of the viewport and actually has somewhere to scroll to. */
function isPageScroller(el: Element, win: Window): boolean {
  // A page that renders itself in a full-size iframe (a design export's device switcher) scrolls in there.
  const inner = frameWindow(el);
  if (inner) return el.clientHeight >= win.innerHeight * 0.6 && documentScrolls(inner.document, inner);
  if (el.scrollHeight <= el.clientHeight + 1) return false;
  if (el.clientHeight < win.innerHeight * 0.6) return false;
  const { overflowY } = win.getComputedStyle(el);
  return overflowY === 'auto' || overflowY === 'scroll';
}

function documentScrolls(doc: Document, win: Window): boolean {
  const root = doc.scrollingElement ?? doc.documentElement;
  return root.scrollHeight > win.innerHeight + 1;
}

/**
 * Find the page's scroller by scanning, when the document itself does not
 * scroll. O(n) over the DOM, so this runs once per attach, not per frame.
 */
export function findPageScroller(doc: Document): Element | null {
  const win = doc.defaultView;
  if (!win) return null;
  SCROLLERS.delete(doc);
  if (documentScrolls(doc, win)) return null;
  let best: Element | null = null;
  for (const el of doc.querySelectorAll('div, main, section, article, iframe')) {
    if (!isPageScroller(el, win)) continue;
    if (!best || el.clientHeight > best.clientHeight) best = el;
  }
  if (best) SCROLLERS.set(doc, best);
  return best;
}

/**
 * Adopt the target of a capture-phase `scroll` event if it is the page's
 * scroller. Called from the listener that already fires on every scroll, so
 * the page that renders after our scan still gets found the moment it moves.
 */
export function notePageScroller(doc: Document, target: EventTarget | null): void {
  const win = doc.defaultView;
  // Cross-realm: an iframe's nodes are not the host's `Element`, so test against
  // the frame's own constructor.
  if (!win || !(target instanceof win.Element)) return;
  if (SCROLLERS.get(doc) === target) return;
  if (documentScrolls(doc, win) || !isPageScroller(target, win)) return;
  SCROLLERS.set(doc, target);
}

/** The page's scroll offset: the document's own plus its scroller's, if any. */
export function scrollOffset(win: Window): { x: number; y: number } {
  const el = SCROLLERS.get(win.document);
  const inner = el && frameWindow(el);
  return {
    x: (win.scrollX || 0) + (inner ? inner.scrollX : (el?.scrollLeft ?? 0)),
    y: (win.scrollY || 0) + (inner ? inner.scrollY : (el?.scrollTop ?? 0)),
  };
}

/** The one element whose `scrollTop` is the page's scroll. */
export function pageScrollSource(doc: Document): Element | null {
  const el = SCROLLERS.get(doc);
  if (!el) return doc.scrollingElement;
  const inner = frameWindow(el);
  return inner ? inner.document.scrollingElement : el;
}

/** The page's scroller when it is an iframe: nothing outside that frame moves when the page scrolls. */
export function frameScroller(doc: Document): Element | null {
  const el = SCROLLERS.get(doc);
  return el && frameWindow(el) ? el : null;
}

/**
 * A scroll inside an iframe never reaches this window, so each same-origin frame gets its own
 * listener, re-attached on load because a new document (a `srcdoc` swap) brings a new window.
 */
export function watchFrameScrolls({ doc, onScroll }: { doc: Document; onScroll: () => void }): void {
  const watched = new WeakSet<Document>();
  const attach = (el: Element) => {
    const inner = frameWindow(el);
    if (!inner || watched.has(inner.document)) return;
    watched.add(inner.document);
    inner.addEventListener(
      'scroll',
      () => {
        notePageScroller(doc, el);
        onScroll();
      },
      { passive: true },
    );
  };
  for (const el of doc.querySelectorAll('iframe')) attach(el);
  // An iframe's `load` does not bubble, but the capture phase sees it.
  doc.addEventListener('load', (e) => e.target instanceof Element && attach(e.target), { capture: true });
}

/** A viewport point in document coordinates. */
export function toDoc({ x, y, win = window }: { x: number; y: number; win?: Window }): { x: number; y: number } {
  const o = scrollOffset(win);
  return { x: x + o.x, y: y + o.y };
}

/** A document point in viewport coordinates. */
export function toClient({ x, y, win = window }: { x: number; y: number; win?: Window }): { x: number; y: number } {
  const o = scrollOffset(win);
  return { x: x - o.x, y: y - o.y };
}

let tracking = false;

/**
 * Follow the scroller of the page this overlay sits on. Not for the viewer: its own
 * document holds tall panels that would pass for one, and it registers each frame.
 */
export function trackPageScroller(): void {
  if (tracking) return;
  tracking = true;
  findPageScroller(document);
  // Capture: a scroll on an element never bubbles to `window`.
  window.addEventListener('scroll', (e) => notePageScroller(document, e.target), { passive: true, capture: true });
}

export function scrollPageBy(win: Window, dx: number, dy: number): void {
  const el = SCROLLERS.get(win.document);
  const inner = el && frameWindow(el);
  if (inner) inner.scrollBy(dx, dy);
  else if (el) el.scrollBy(dx, dy);
  else win.scrollBy(dx, dy);
}

export function scrollPageTo(win: Window, options: ScrollToOptions): void {
  const el = SCROLLERS.get(win.document);
  const inner = el && frameWindow(el);
  if (inner) inner.scrollTo(options);
  else if (el) el.scrollTo(options);
  else win.scrollTo(options);
}
