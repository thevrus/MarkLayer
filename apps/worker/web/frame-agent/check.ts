import { isInsideMarkLayer } from '@ext/lib/overlay-tags';
import { scrollOffset } from '@ext/lib/scroller';
import { captureTarget } from '@ext/lib/selector';
import type { PageCheck, PageFinding } from '../../shared/frame-protocol';
import { type Color, contrastRatio, opaque, over, parseColor, toHex, WHITE } from './color';

/** Rows past this say the same thing again; `total` still counts them. */
const MAX_PER_RULE = 25;
/** A page of a hundred thousand text nodes gets a partial answer rather than a frozen tab. */
const BUDGET_MS = 1500;

type Issue = PageFinding['issue'];
interface Hit {
  el: Element;
  issue: Issue;
}

const styleOf = (el: Element) => (el.ownerDocument.defaultView ?? window).getComputedStyle(el);

/** Rendered at all: not `display:none`, hidden or fully faded, here or above. */
function isRendered(el: Element): boolean {
  if (typeof el.checkVisibility !== 'function') return styleOf(el).display !== 'none';
  return el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
}

/** Screen-reader-only text is clipped to a pixel, and a tracking image is one. */
const isTiny = (r: { width: number; height: number }) => r.width <= 2 || r.height <= 2;

const hiddenFromReaders = (el: Element) => !!el.closest('[aria-hidden="true"]');

function lacksAlt(img: HTMLImageElement): boolean {
  if (img.hasAttribute('alt') || hiddenFromReaders(img)) return false;
  if (/^(presentation|none)$/.test(img.getAttribute('role') ?? '')) return false;
  return !['aria-label', 'aria-labelledby', 'title'].some((name) => img.getAttribute(name)?.trim());
}

/** An SVG without a size of its own reports no natural width even when it loaded. */
const isSvg = (src: string) => /\.svg([?#]|$)|^data:image\/svg/i.test(src);

function isBroken(img: HTMLImageElement): boolean {
  const src = img.currentSrc || img.src;
  if (!src || !img.complete || img.naturalWidth > 0 || isSvg(src)) return false;
  // Asked for at a pixel, or marked as saying nothing and taking no room: a tracker, which blockers stop.
  if ([img.getAttribute('width'), img.getAttribute('height')].some((v) => v !== null && Number(v) <= 2)) return false;
  return !(isTiny(img.getBoundingClientRect()) && img.getAttribute('alt') === '');
}

/** The last step of the address, without its query, which can carry a signature. */
function fileName(img: HTMLImageElement): string | undefined {
  const src = img.currentSrc || img.src;
  if (!/^https?:/i.test(src)) return undefined;
  const last = src.split(/[?#]/)[0]?.split('/').pop() ?? '';
  try {
    return decodeURIComponent(last).slice(0, 80) || undefined;
  } catch {
    return last.slice(0, 80) || undefined;
  }
}

function imageHits(doc: Document): Hit[] {
  const hits: Hit[] = [];
  for (const img of doc.querySelectorAll('img')) {
    if (isInsideMarkLayer(img) || !isRendered(img)) continue;
    if (isBroken(img)) hits.push({ el: img, issue: { rule: 'image', file: fileName(img) } });
    else if (lacksAlt(img) && !isTiny(img.getBoundingClientRect())) {
      hits.push({ el: img, issue: { rule: 'alt', file: fileName(img) } });
    }
  }
  return hits;
}

function headingLevel(el: Element): number {
  const native = /^H([1-6])$/.exec(el.tagName);
  return Number(el.getAttribute('aria-level') ?? native?.[1] ?? 2);
}

function headingHits(doc: Document): Hit[] {
  const hits: Hit[] = [];
  let above = 0;
  for (const el of doc.querySelectorAll('h1,h2,h3,h4,h5,h6,[role="heading"]')) {
    const role = el.getAttribute('role');
    if ((role && role !== 'heading') || isInsideMarkLayer(el) || !isRendered(el) || hiddenFromReaders(el)) continue;
    const level = headingLevel(el);
    if (!Number.isInteger(level) || level < 1 || level > 9) continue;
    if (above > 0 && level > above + 1) hits.push({ el, issue: { rule: 'heading', level, above } });
    above = level;
  }
  return hits;
}

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
const overlaps = (a: Box, b: Box) =>
  Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
  Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;

/** A `::before` or `::after` lifted out of the flow, which is how overlays and scrims are drawn. */
const hasLiftedPseudo = (el: Element) => {
  const win = el.ownerDocument.defaultView ?? window;
  return ['::before', '::after'].some((pseudo) => {
    const s = win.getComputedStyle(el, pseudo);
    return s.content !== 'none' && s.content !== 'normal' && /absolute|fixed/.test(s.position);
  });
};

/**
 * Whether something other than an ancestor may be painted behind the text: a hero photo beside it in
 * the tree, a scrim. Its colour cannot be read off styles, so such text is left out, never guessed at.
 */
function mayHaveBackdrop({ path, box }: { path: Element[]; box: Box }): boolean {
  return path.some((el, i) => {
    if (hasLiftedPseudo(el)) return true;
    return Array.from(el.children).some((child) => {
      if (child === path[i - 1]) return false;
      const { position, display } = styleOf(child);
      const lifted = position === 'absolute' || position === 'fixed';
      // Inline neighbours share the text's lines, so their boxes cross it without sitting behind it.
      if (!lifted && (i === 0 || display.startsWith('inline') || display === 'none')) return false;
      return overlaps(child.getBoundingClientRect(), box);
    });
  });
}

/** What the text is painted on, and the ancestors read to find it; null when styles alone cannot say. */
function backgroundOf(el: Element): { color: Color; path: Element[] } | null {
  const path: Element[] = [];
  const layers: Color[] = [];
  for (let at: Element | null = el; at; at = at.parentElement) {
    const s = styleOf(at);
    path.push(at);
    if (s.backgroundImage !== 'none' || Number(s.opacity) < 1 || s.mixBlendMode !== 'normal') return null;
    if (s.filter !== 'none') return null;
    const color = parseColor(s.backgroundColor);
    if (!color) return null;
    if (color.a > 0) layers.push(color);
    if (opaque(color)) break;
    // Lifted out of its parent with nothing solid of its own: what it floats over is anyone's guess.
    if (/absolute|fixed|sticky/.test(s.position)) return null;
    if (!at.parentElement && /dark/.test(s.colorScheme)) return null;
  }
  return { color: layers.reduceRight((below, layer) => over({ top: layer, below }), WHITE), path };
}

/** WCAG 1.4.3: large text, 24px or bold from 18.66px, may be fainter. */
const needed = (s: CSSStyleDeclaration) => {
  const size = Number.parseFloat(s.fontSize);
  return size >= 24 || (size >= 18.66 && Number(s.fontWeight) >= 700) ? 3 : 4.5;
};

const DISABLED = ':disabled,[aria-disabled="true"],option,script,style,noscript,template,svg';

function contrastIssue(node: Text): Hit | null {
  const el = node.parentElement;
  if (!el || el.closest(DISABLED) || isInsideMarkLayer(el) || !isRendered(el)) return null;
  const s = styleOf(el);
  if (s.textShadow !== 'none' || s.backgroundClip === 'text') return null;
  const ink = parseColor(s.webkitTextFillColor || s.color);
  // Fully clear text is a picture's hidden label, or waiting on an animation.
  if (!ink || ink.a === 0) return null;
  const behind = backgroundOf(el);
  if (!behind) return null;
  const fg = over({ top: ink, below: behind.color });
  // Down, never up: 4.499 reported as "4.5:1, needs 4.5:1" reads as a bug.
  const ratio = Math.floor(contrastRatio(fg, behind.color) * 100) / 100;
  const need = needed(s);
  if (ratio >= need) return null;

  const range = el.ownerDocument.createRange();
  range.selectNodeContents(node);
  const box = range.getBoundingClientRect();
  if (isTiny(box) || box.right + scrollOffset(window).x < 0 || isTiny(el.getBoundingClientRect())) return null;
  if (mayHaveBackdrop({ path: behind.path, box })) return null;
  return { el, issue: { rule: 'contrast', ratio, needed: need, fg: toHex(fg), bg: toHex(behind.color), count: 1 } };
}

/** One finding per pair of colours: a grey used forty times is one decision to fix, not forty. */
function contrastHits({ doc, deadline }: { doc: Document; deadline: number }): { hits: Hit[]; partial: boolean } {
  const pairs = new Map<string, Hit>();
  if (!doc.body) return { hits: [], partial: false };
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  let last: Element | null = null;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (performance.now() > deadline) return { hits: [...pairs.values()], partial: true };
    if (!(node instanceof Text) || node.parentElement === last || !/[\p{L}\p{N}]/u.test(node.data)) continue;
    last = node.parentElement;
    const hit = contrastIssue(node);
    if (hit?.issue.rule !== 'contrast') continue;
    const { fg, bg, needed: need } = hit.issue;
    const key = `${fg} ${bg} ${need}`;
    const seen = pairs.get(key);
    if (seen?.issue.rule === 'contrast') seen.issue.count++;
    else pairs.set(key, hit);
  }
  return { hits: [...pairs.values()], partial: false };
}

const MEDIA = 'img,svg,canvas,video,iframe,object,embed';

/** No text or media showing, as when a page's own script failed in the frame. Text in a shadow root is out of reach too. */
export function isBlank(doc: Document): boolean {
  if (!doc.body) return true;
  const shows = (el: Element | null) =>
    !!el && !isInsideMarkLayer(el) && isRendered(el) && !isTiny(el.getBoundingClientRect());
  if (Array.from(doc.body.querySelectorAll(MEDIA)).some(shows)) return false;
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.textContent?.trim() && shows(node.parentElement)) return false;
  }
  return true;
}

/** What code alone can tell is wrong with a page. Anything it cannot be sure of it leaves out. */
export function checkPage(doc: Document): PageCheck {
  const contrast = contrastHits({ doc, deadline: performance.now() + BUDGET_MS });
  const images = imageHits(doc);
  const rules = [
    images.filter((h) => h.issue.rule === 'image'),
    images.filter((h) => h.issue.rule === 'alt'),
    contrast.hits,
    headingHits(doc),
  ];
  const { x, y } = scrollOffset(window);
  const findings = rules.flatMap((hits) =>
    hits.slice(0, MAX_PER_RULE).map(({ el, issue }): PageFinding => {
      const rect = el.getBoundingClientRect();
      const anchor = { x: rect.x + x, y: rect.y + y };
      return { issue, ...anchor, target: captureTarget({ el, anchor }) };
    }),
  );
  const total = rules.reduce((n, hits) => n + hits.length, 0);
  return { findings, total, partial: contrast.partial, blank: total === 0 && isBlank(doc) };
}
