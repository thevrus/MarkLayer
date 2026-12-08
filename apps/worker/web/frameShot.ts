import type { Box } from '@ext/lib/pin-shot';

/**
 * Part of the framed page, drawn from its DOM. The proxy serves the page same-origin,
 * so the document is readable, and shooting it rather than the viewer leaves MarkLayer's
 * overlay out by construction. `modern-screenshot` loads on demand, so this costs the
 * viewer's entry bundle nothing.
 *
 * The root keeps its own width (a narrower one would reflow the page) and is cut to the
 * crop's height, shifted up to the crop; the horizontal cut happens on the bitmap.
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
  const { domToCanvas } = await import('modern-screenshot');
  const scale = Math.min(window.devicePixelRatio || 1, 2);
  const canvas = await domToCanvas(root, {
    width: root.clientWidth,
    height: crop.height,
    scale,
    backgroundColor: pageBackdrop(root.ownerDocument),
    style: { transform: `translateY(${-crop.y}px)` },
    timeout: 5000,
  });
  return createImageBitmap(canvas, crop.x * scale, 0, crop.width * scale, crop.height * scale);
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
