import type { CommentRegion, CommentSpot, SelectionRect, TargetElement } from '@marklayer/types/ops';
import { anchorGeneration } from './anchor-generation';
import { scrollOffset } from './scroller';
import { textFingerprint } from './selector';

// The stored `offsetX/offsetY` are absolute doc px from the target's top-left, but a
// responsive reflow can resize the box between capture and re-anchor. Scaling the offset by
// `currentSize / capturedSize` keeps the point at the same relative spot instead of drifting
// off the element; with no captured size the scale is 1 and the offset stays absolute.

/** What re-anchoring reads of a target: the web viewer's frame agent is sent only this much. */
export type AnchorTarget = Pick<TargetElement, 'selector' | 'tag' | 'rect' | 'offsetX' | 'offsetY' | 'text'>;

export interface AnchorContext {
  doc?: Document;
  win?: Window;
}

/** `primary` = stored selector matched; `text` = tag+text fingerprint fallback;
 *  `page` = a page box in a document we paginate ourselves (a PDF, an image). */
export type AnchorStrategy = 'primary' | 'text' | 'page';

export interface ResolvedAnchor {
  x: number;
  y: number;
  /** Current element size / captured element size (X axis). 1 when unknown. */
  scaleX: number;
  /** Current element size / captured element size (Y axis). 1 when unknown. */
  scaleY: number;
  strategy: AnchorStrategy;
  /** The element is on the page but not rendered (a closed tab), so `x`/`y` point nowhere. */
  hidden?: true;
  el: Element;
}

const TEXT_FALLBACK_SCAN_LIMIT = 1000;

// Memo keyed by the op's stable `target` reference. WeakMap so dropped ops
// don't pin elements. Fast path: `isConnected` is the only DOM call.
// Failures are memoized too: an unresolvable anchor would otherwise re-run the
// full-document text-fingerprint scan (innerText over up to 1000 candidates)
// on every redraw — at scroll frequency for one orphaned op. A selector can
// only start matching after the DOM changes, so a failure stays cached until
// the mutation observer bumps the generation, or the lookup moves to another
// document: the web viewer's frame swaps about:blank for the page unobserved.
type ResolveMemo = { el: Element; strategy: AnchorStrategy } | { failedGen: number; doc: Document };
const RESOLVE_MEMO = new WeakMap<AnchorTarget, ResolveMemo>();

/** `display: none`, on it or around it: no boxes at all, unlike an element collapsed to zero size. */
const isUnrendered = ({ el, rect }: { el: Element; rect: DOMRect }) =>
  rect.width === 0 && rect.height === 0 && el.getClientRects().length === 0;

// Squared distance from `el`'s current center to the captured center —
// tiebreaker when text-fingerprint matches multiple nodes.
function distanceToCaptured(el: Element, target: AnchorTarget, win: Window): number {
  const cap = target.rect;
  if (!cap) return Number.POSITIVE_INFINITY;
  const r = el.getBoundingClientRect();
  // A hidden twin sits at 0,0, which could otherwise win over the one on screen.
  if (isUnrendered({ el, rect: r })) return Number.POSITIVE_INFINITY;
  const o = scrollOffset(win);
  const cx = r.x + r.width / 2 + o.x;
  const cy = r.y + r.height / 2 + o.y;
  const tx = cap.x + cap.width / 2;
  const ty = cap.y + cap.height / 2;
  const dx = cx - tx;
  const dy = cy - ty;
  return dx * dx + dy * dy;
}

// Two-phase scan: cheap `textContent` substring prefilter, then `innerText`
// verification via the same `textFingerprint` used at capture time so the
// algorithms stay in lockstep. Ties broken by closest-to-captured-rect.
function findByTextFingerprint(target: AnchorTarget, doc: Document, win: Window): Element | null {
  if (!target.tag || !target.text) return null;
  let nodes: NodeListOf<Element>;
  try {
    nodes = doc.querySelectorAll(target.tag);
  } catch {
    return null;
  }
  const limit = Math.min(nodes.length, TEXT_FALLBACK_SCAN_LIMIT);
  // Cheap textContent prefilter before paying for innerText; skip on short
  // fingerprints (e.g. "Submit") which would match everything.
  const probe = target.text.slice(0, Math.min(25, target.text.length));
  const usePrefilter = probe.length >= 12;

  const verified: Element[] = [];
  for (let i = 0; i < limit; i++) {
    const el = nodes[i];
    if (!el) continue;
    if (usePrefilter && !el.textContent?.includes(probe)) continue;
    if (textFingerprint(el) === target.text) verified.push(el);
  }
  let best = verified[0];
  if (!best) return null;
  if (verified.length === 1) return best;
  let bestD = distanceToCaptured(best, target, win);
  for (let i = 1; i < verified.length; i++) {
    const candidate = verified[i];
    if (!candidate) continue;
    const d = distanceToCaptured(candidate, target, win);
    if (d < bestD) {
      best = candidate;
      bestD = d;
    }
  }
  return best;
}

// Element-relative scale factors for the current re-anchor: how much the
// target's box has grown/shrunk since capture, per axis. Guarded so a missing
// captured rect or a zero-size box (display:none, not-yet-laid-out) degrades
// to 1 (today's absolute-offset behavior) rather than exploding the
// reprojected point.
function elementScale({ rect, target }: { rect: DOMRect; target: AnchorTarget }): {
  scaleX: number;
  scaleY: number;
} {
  const cap = target.rect;
  if (!cap || !(cap.width > 0) || !(cap.height > 0) || !(rect.width > 0) || !(rect.height > 0)) {
    return { scaleX: 1, scaleY: 1 };
  }
  return { scaleX: rect.width / cap.width, scaleY: rect.height / cap.height };
}

// Reproject the stored offset against the element's CURRENT rect as a
// fraction of its (possibly resized) box — shared by both the memo-hit and
// fresh-resolve paths so they can never drift out of lockstep.
function projectAnchor({
  el,
  rect,
  win,
  target,
  offsetX,
  offsetY,
  strategy,
}: {
  el: Element;
  rect: DOMRect;
  win: Window;
  target: AnchorTarget;
  offsetX: number;
  offsetY: number;
  strategy: AnchorStrategy;
}): ResolvedAnchor {
  const { scaleX, scaleY } = elementScale({ rect, target });
  // Captured without a box (`display: contents`, an image map's area): having none now says nothing.
  const hadBox = !target.rect || target.rect.width > 0 || target.rect.height > 0;
  const o = scrollOffset(win);
  return {
    x: rect.x + o.x + offsetX * scaleX,
    y: rect.y + o.y + offsetY * scaleY,
    scaleX,
    scaleY,
    strategy,
    ...(hadBox && isUnrendered({ el, rect }) && { hidden: true }),
    el,
  };
}

/**
 * Where in its element's box a mark was left; null when it was never bound to one. Legacy ops
 * without `offsetX/Y` get it from `fallback`, the stored doc-px point, and the captured rect.
 */
function anchorOffset({
  target,
  fallback,
}: {
  target: AnchorTarget | undefined;
  fallback?: { docX: number; docY: number };
}): { offsetX: number; offsetY: number } | null {
  if (!target?.selector) return null;
  const { offsetX, offsetY, rect } = target;
  if (offsetX !== undefined && offsetY !== undefined) return { offsetX, offsetY };
  return rect && fallback ? { offsetX: fallback.docX - rect.x, offsetY: fallback.docY - rect.y } : null;
}

// Reproject an op's element anchor against the element's CURRENT rect.
export function resolveAnchorPoint(
  target: AnchorTarget | undefined,
  ctx?: AnchorContext,
  fallback?: { docX: number; docY: number },
): ResolvedAnchor | null {
  const offset = anchorOffset({ target, fallback });
  if (!target || !offset) return null;
  const { offsetX, offsetY } = offset;
  const doc = ctx?.doc ?? document;
  const win = ctx?.win ?? doc.defaultView ?? window;

  const memo = RESOLVE_MEMO.get(target);
  if (memo && 'el' in memo && memo.el.isConnected && memo.el.ownerDocument === doc) {
    const rect = memo.el.getBoundingClientRect();
    return projectAnchor({ el: memo.el, rect, win, target, offsetX, offsetY, strategy: memo.strategy });
  }
  if (memo && 'failedGen' in memo && memo.failedGen === anchorGeneration() && memo.doc === doc) return null;

  let el: Element | null = null;
  let strategy: AnchorStrategy = 'primary';
  try {
    el = doc.querySelector(target.selector);
  } catch {
    el = null;
  }
  if (!el?.isConnected) {
    el = findByTextFingerprint(target, doc, win);
    strategy = 'text';
  }
  if (!el?.isConnected) {
    RESOLVE_MEMO.set(target, { failedGen: anchorGeneration(), doc });
    return null;
  }
  RESOLVE_MEMO.set(target, { el, strategy });
  const rect = el.getBoundingClientRect();
  return projectAnchor({ el, rect, win, target, offsetX, offsetY, strategy });
}

/** Whether a mark was bound to an element that is no longer on the page; one never bound to any is not lost. */
export const isAnchorLost = ({
  target,
  strategy,
  fallback,
}: {
  target: AnchorTarget | undefined;
  strategy: AnchorStrategy | null;
  fallback: { docX: number; docY: number };
}): boolean => strategy === null && anchorOffset({ target, fallback }) !== null;

// Returns the resolved point plus the delta from the op's stored anchor —
// callers shift either a single point (pin) or a multi-rect shape by the
// delta. When resolution fails, or the element is hidden, returns the fallback with zero delta.
export interface AnchorDelta {
  x: number;
  y: number;
  /**
   * The anchor keeps its relative position inside the element's box, so it
   * scales with a resize. Every consumer is an op that scales its whole extent
   * alongside it (`reprojectRects`, `reprojectBox`) — a selection or an area
   * marks a region of content, so it grows and shrinks with that content.
   */
  dx: number;
  dy: number;
  /** Element-relative size scale since capture (X axis). 1 when unresolved. */
  scaleX: number;
  /** Element-relative size scale since capture (Y axis). 1 when unresolved. */
  scaleY: number;
  /** Set for a hidden element too: it was found, so its mark is not lost. */
  strategy: AnchorStrategy | null;
  hidden?: true;
}
export function applyAnchorDelta(
  target: AnchorTarget | undefined,
  fallback: { docX: number; docY: number },
  ctx?: AnchorContext,
): AnchorDelta {
  const anchor = resolveAnchorPoint(target, ctx, fallback);
  if (!anchor || anchor.hidden) {
    const { strategy = null, hidden } = anchor ?? {};
    return { x: fallback.docX, y: fallback.docY, dx: 0, dy: 0, scaleX: 1, scaleY: 1, strategy, hidden };
  }
  return {
    x: anchor.x,
    y: anchor.y,
    dx: anchor.x - fallback.docX,
    dy: anchor.y - fallback.docY,
    scaleX: anchor.scaleX,
    scaleY: anchor.scaleY,
    strategy: anchor.strategy,
  };
}

export interface ReprojectedRects {
  /** Re-anchored top-left of the FIRST rect, in doc px. */
  x: number;
  y: number;
  /** Every rect re-anchored and size-scaled, in doc px. */
  rects: SelectionRect[];
  /** Bounding box over `rects`, in doc px. */
  bounds: { x: number; y: number; width: number; height: number };
  strategy: AnchorStrategy | null;
}

// Re-anchor a multi-rect shape (a text selection) against its target element's
// current box. The stored offset was recorded relative to the FIRST rect, so
// every rect shifts by the same delta while its offset-from-first and its own
// size scale with the element — the first rect lands exactly on the anchor and
// the shape stays coherent through a reflow. Bounds come out of the same pass
// rather than a second walk over the results.
export function reprojectRects({
  target,
  rects,
  ctx,
}: {
  target: AnchorTarget | undefined;
  rects: readonly SelectionRect[];
  ctx?: AnchorContext;
}): ReprojectedRects | null {
  const first = rects[0];
  if (!first) return null;
  return rectsFromDelta({ rects, delta: applyAnchorDelta(target, { docX: first.x, docY: first.y }, ctx) });
}

/** `reprojectRects` given the first rect's resolved delta, for a caller that resolved it elsewhere. */
export function rectsFromDelta({
  rects,
  delta,
}: {
  rects: readonly SelectionRect[];
  delta: Pick<AnchorDelta, 'dx' | 'dy' | 'scaleX' | 'scaleY' | 'strategy'>;
}): ReprojectedRects | null {
  const first = rects[0];
  if (!first) return null;
  const { dx, dy, scaleX, scaleY, strategy } = delta;
  const x = first.x + dx;
  const y = first.y + dy;

  const out: SelectionRect[] = [];
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const r of rects) {
    const rect = {
      x: x + (r.x - first.x) * scaleX,
      y: y + (r.y - first.y) * scaleY,
      width: r.width * scaleX,
      height: r.height * scaleY,
    };
    out.push(rect);
    minX = Math.min(minX, rect.x);
    minY = Math.min(minY, rect.y);
    maxX = Math.max(maxX, rect.x + rect.width);
    maxY = Math.max(maxY, rect.y + rect.height);
  }
  return { x, y, rects: out, bounds: { x: minX, y: minY, width: maxX - minX, height: maxY - minY }, strategy };
}

// Re-anchor an axis-aligned box (an area annotation) stored as two corners:
// top-left tracks the element, width/height scale with it.
export function reprojectBox({
  target,
  startX,
  startY,
  endX,
  endY,
  ctx,
}: {
  target: AnchorTarget | undefined;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  ctx?: AnchorContext;
}): { x: number; y: number; width: number; height: number; strategy: AnchorStrategy | null } {
  const delta = applyAnchorDelta(target, { docX: Math.min(startX, endX), docY: Math.min(startY, endY) }, ctx);
  return boxFromDelta({ startX, startY, endX, endY, delta });
}

/** A comment's region at its element's current size; its corner is the pin, which re-anchors as a point. */
export const scaleRegion = ({
  region,
  delta,
}: {
  region: CommentRegion | undefined;
  delta: Pick<AnchorDelta, 'scaleX' | 'scaleY'>;
}): CommentRegion | undefined => region && { width: region.width * delta.scaleX, height: region.height * delta.scaleY };

/** A comment's pin and region where its element has them now, in document coordinates. */
export function resolveSpot({ target, spot }: { target: AnchorTarget | undefined; spot: CommentSpot }): CommentSpot & {
  strategy: AnchorStrategy | null;
  hidden?: true;
} {
  const delta = applyAnchorDelta(target, { docX: spot.x, docY: spot.y });
  const { x, y, strategy, hidden } = delta;
  return { x, y, region: scaleRegion({ region: spot.region, delta }), strategy, hidden };
}

/** `reprojectBox` given its top-left corner's resolved delta. */
export function boxFromDelta({
  startX,
  startY,
  endX,
  endY,
  delta,
}: {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  delta: Pick<AnchorDelta, 'dx' | 'dy' | 'scaleX' | 'scaleY' | 'strategy'>;
}): { x: number; y: number; width: number; height: number; strategy: AnchorStrategy | null } {
  return {
    x: Math.min(startX, endX) + delta.dx,
    y: Math.min(startY, endY) + delta.dy,
    width: Math.abs(endX - startX) * delta.scaleX,
    height: Math.abs(endY - startY) * delta.scaleY,
    strategy: delta.strategy,
  };
}
