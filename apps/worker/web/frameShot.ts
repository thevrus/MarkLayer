import { type Box, SHOT_SIZE } from '@ext/lib/pin-shot';
import { DOC_PAGE_ATTR } from './docAnchor';

/** The library's own empty placeholder, handed back for assets outside the crop so they are never fetched. */
const OFF_CROP_ASSET = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

/**
 * The crop slid inside the root's width. The bitmap cut asks the canvas for exactly
 * `crop.width` at `crop.x`, so a crop overhanging the right edge — the agent's
 * reported width and the root's can disagree by a scrollbar — used to throw and
 * lose the whole shot. Sliding preserves the width, and with it the marker's math.
 */
export function shotCrop({ crop, rootWidth }: { crop: Box; rootWidth: number }): Box {
  const width = Math.min(Math.max(crop.width, 0), Math.max(rootWidth, 0));
  const x = Math.min(Math.max(crop.x, 0), Math.max(rootWidth - width, 0));
  return { ...crop, x, width };
}

interface DocRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** The crop grown by its own size on every side, up to a usual shot's — the halo shadows, sticky bars and overflow bleed paint into. */
function nearCrop(crop: Box): DocRect {
  const marginX = Math.min(crop.width, SHOT_SIZE.width);
  const marginY = Math.min(crop.height, SHOT_SIZE.height);
  return {
    left: crop.x - marginX,
    top: crop.y - marginY,
    right: crop.x + crop.width + marginX,
    bottom: crop.y + crop.height + marginY,
  };
}

function docRectOf(el: Element): DocRect {
  const view = el.ownerDocument.defaultView;
  const rect = el.getBoundingClientRect();
  const scrollX = view?.scrollX ?? 0;
  const scrollY = view?.scrollY ?? 0;
  return {
    left: rect.left + scrollX,
    top: rect.top + scrollY,
    right: rect.right + scrollX,
    bottom: rect.bottom + scrollY,
  };
}

const intersects = (a: DocRect, b: DocRect): boolean =>
  a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom;

/**
 * Every element intersecting the crop's halo, plus its ancestors. The ancestors are
 * the half that matters: a child painted into the crop by overflow or transform
 * keeps its whole chain in the clone, whatever the chain's own box says.
 */
export function nearElements({ root, crop }: { root: Element; crop: Box }): Set<Element> {
  const near = nearCrop(crop);
  const kept = new Set<Element>([root]);
  for (const el of root.querySelectorAll('*')) {
    if (!intersects(docRectOf(el), near)) continue;
    for (let node: Element | null = el; node && !kept.has(node); node = node.parentElement) kept.add(node);
  }
  return kept;
}

/**
 * The clone filter: subtrees wholly below the halo are dropped, everything else
 * stays. Below is the only safe direction — removing what sits under the crop
 * cannot move what the crop shows, while removing what sits above it would shift
 * the whole page up into the wrong slice. Skipping the below-fold clone is most
 * of a long page's style-copying and asset work.
 */
export function belowCropFilter({ root, crop }: { root: Element; crop: Box }): (node: Node) => boolean {
  const near = nearCrop(crop);
  const kept = nearElements({ root, crop });
  // Realm-safe element check: the framed document's elements fail this window's `instanceof Element`.
  const isElement = (node: Node): node is Element => 'getBoundingClientRect' in node;
  return (node) => {
    if (!isElement(node) || kept.has(node)) return true;
    // Not kept and not wholly below the halo: above or beside the crop, where
    // removing it would reflow the region being shot. Keep it.
    return docRectOf(node).top < near.bottom;
  };
}

/** The frame an uploaded video is stopped on. Painted straight from the player: a clone would have to load and seek it again. */
function shootVideo({ video, shot, scale }: { video: HTMLVideoElement; shot: Box; scale: number }) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(shot.width * scale);
  canvas.height = Math.round(shot.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No canvas');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const at = docRectOf(video);
  ctx.scale(scale, scale);
  ctx.drawImage(video, at.left - shot.x, at.top - shot.y, at.right - at.left, at.bottom - at.top);
  return createImageBitmap(canvas);
}

const CSS_URL = /url\(["']?([^"')]+)["']?\)/g;

/**
 * The asset URLs the crop itself paints — images, video posters and painted
 * background-images inside the halo. Everything else the clone would fetch is
 * outside the shot and gets the placeholder instead of a network round trip:
 * on a page with hundreds of assets, embedding all of them (four at a time)
 * was what timed the shot out and lost it.
 */
export function cropAssets({ root, crop }: { root: Element; crop: Box }): Set<string> {
  const doc = root.ownerDocument;
  const near = nearCrop(crop);
  const urls = new Set<string>();
  const add = (raw: string | null | undefined) => {
    if (!raw) return;
    urls.add(raw);
    try {
      urls.add(new URL(raw, doc.baseURI).href);
    } catch {
      // Not resolvable even against the page; the raw form is already kept.
    }
  };

  const view = doc.defaultView;
  for (const el of root.querySelectorAll('*')) {
    if (!intersects(docRectOf(el), near)) continue;
    // Tag names, not `instanceof` the viewer's own classes: the framed document
    // is another realm, whose elements fail this window's instanceof checks.
    if (el.tagName === 'IMG') {
      const img = el as HTMLImageElement;
      add(img.currentSrc || img.src);
    } else if (el.tagName === 'VIDEO') {
      const video = el as HTMLVideoElement;
      add(video.currentSrc || video.src);
      add(video.poster);
    } else if (el.namespaceURI?.includes('svg') && el.tagName.toLowerCase() === 'image') {
      add(el.getAttribute('href') ?? el.getAttribute('xlink:href'));
    }
    const background = view ? view.getComputedStyle(el).backgroundImage : '';
    if (background && background !== 'none') {
      for (const match of background.matchAll(CSS_URL)) add(match[1]);
    }
  }
  return urls;
}

/**
 * Part of the framed page, drawn from its DOM. The proxy serves the page same-origin,
 * so the document is readable, and shooting it rather than the viewer leaves MarkLayer's
 * overlay out by construction. `modern-screenshot` loads on demand, so this costs the
 * viewer's entry bundle nothing.
 *
 * The root keeps its own width (a narrower one would reflow the page) and is cut to the
 * crop's height, shifted up to the crop; the horizontal cut happens on the bitmap.
 * The clone and its asset fetches are scoped to the crop (see `belowCropFilter` and
 * `cropAssets`): the shot is one small box, and everything past it is pure cost —
 * and, past a timeout, the difference between a screenshot and none at all.
 */
export async function shootFrame({
  frame,
  crop,
}: {
  frame: HTMLIFrameElement | null;
  crop: Box;
}): Promise<ImageBitmap> {
  const root = frame?.contentDocument?.documentElement;
  if (!root) throw new Error('Page not readable');
  const scale = Math.min(window.devicePixelRatio || 1, 2);
  const shot = shotCrop({ crop, rootWidth: root.clientWidth });
  const video = root.querySelector<HTMLVideoElement>(`[${DOC_PAGE_ATTR}] > video`);
  if (video) return shootVideo({ video, shot, scale });
  const { domToCanvas } = await import('modern-screenshot');
  const assets = cropAssets({ root, crop: shot });
  const canvas = await domToCanvas(root, {
    width: root.clientWidth,
    height: shot.height,
    scale,
    backgroundColor: pageBackdrop(root.ownerDocument),
    style: { transform: `translateY(${-shot.y}px)` },
    timeout: 5000,
    filter: belowCropFilter({ root, crop: shot }),
    fetchFn: async (url) => {
      if (assets.has(url)) return false;
      try {
        if (assets.has(new URL(url, root.ownerDocument.baseURI).href)) return false;
      } catch {
        // Unresolvable either way; the placeholder below is the graceful answer.
      }
      return OFF_CROP_ASSET;
    },
  });
  return createImageBitmap(canvas, shot.x * scale, 0, shot.width * scale, shot.height * scale);
}

const isTransparent = (color: string): boolean => color === 'transparent' || /^rgba\(.*,\s*0\)$/.test(color);

/**
 * What the page is painted on. modern-screenshot sets `backgroundColor` on the cloned root
 * with `!important`, so a fixed white erased a dark page's own background and left its
 * light text invisible.
 */
export function pageBackdrop(doc: Document): string {
  const view = doc.defaultView;
  if (!view) return '#ffffff';
  for (const el of [doc.documentElement, doc.body]) {
    const color = el ? view.getComputedStyle(el).backgroundColor : '';
    if (color && !isTransparent(color)) return color;
  }
  // Nothing painted: the canvas shows through, dark when the page opts into a dark scheme and the viewer is in one.
  const scheme = `${view.getComputedStyle(doc.documentElement).colorScheme} ${
    doc.querySelector('meta[name="color-scheme"]')?.getAttribute('content') ?? ''
  }`;
  const dark = scheme.includes('dark') && view.matchMedia('(prefers-color-scheme: dark)').matches;
  return dark ? '#121212' : '#ffffff';
}
