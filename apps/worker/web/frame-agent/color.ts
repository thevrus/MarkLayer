/** sRGB, channels 0 to 255 and alpha 0 to 1. */
export interface Color {
  r: number;
  g: number;
  b: number;
  a: number;
}

export const WHITE: Color = { r: 255, g: 255, b: 255, a: 1 };
export const opaque = (c: Color) => c.a >= 1;

const RGB = /^rgba?\(([\d.]+)[, ]+([\d.]+)[, ]+([\d.]+)(?:[,/ ]+([\d.]+))?\)$/;

let pixel: CanvasRenderingContext2D | null = null;
/** `oklch()`, `color()` and the rest, which browsers no longer compute to `rgb()`: painted, then read back. */
function paint(css: string): Color | null {
  pixel ??= Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', {
    willReadFrequently: true,
  });
  if (!pixel) return null;
  pixel.clearRect(0, 0, 1, 1);
  pixel.fillStyle = css;
  pixel.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = pixel.getImageData(0, 0, 1, 1).data;
  if (r === undefined || g === undefined || b === undefined || a === undefined) return null;
  return { r, g, b, a: a / 255 };
}

const parsed = new Map<string, Color | null>();
/** A computed colour, or null when it cannot be read. */
export function parseColor(css: string): Color | null {
  const known = parsed.get(css);
  if (known !== undefined) return known;
  const m = RGB.exec(css);
  const color = m ? { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a: Number(m[4] ?? 1) } : paint(css);
  parsed.set(css, color);
  return color;
}

/** `top` painted over a solid `below`. */
export function over({ top, below }: { top: Color; below: Color }): Color {
  const mix = (t: number, b: number) => t * top.a + b * (1 - top.a);
  return { r: mix(top.r, below.r), g: mix(top.g, below.g), b: mix(top.b, below.b), a: 1 };
}

const linear = (channel: number) => {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const luminance = ({ r, g, b }: Color) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);

/** WCAG's ratio, 1 to 21, either way round. */
export function contrastRatio(a: Color, b: Color): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

export const toHex = ({ r, g, b }: Color) =>
  `#${[r, g, b].map((c) => Math.round(c).toString(16).padStart(2, '0')).join('')}`;
