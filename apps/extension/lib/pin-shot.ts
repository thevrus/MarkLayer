import { type CommentSpot, commentCenter, commentRect, REGION_STROKE } from '@marklayer/types/ops';
import { paintRedactions, shootRedacted } from './redact';
import { inView, opBounds, renderOp } from './renderer';
import type { DrawOp } from './types';

/**
 * The screenshot every new comment carries: the page around its pin, as an ordinary
 * image attachment, so an integration or an agent sees what the pin points at without
 * opening the page. Taken at the click but uploaded only on Post, so a cancelled draft
 * sends nothing. Best effort: any failure resolves to null and the comment posts without it.
 */

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** CSS px kept around a pin: the element it names plus enough of its surroundings to place it. */
export const SHOT_SIZE = { width: 800, height: 500 };
/** A stalled capture or upload gives up after this long, so it never holds a comment back. */
const SHOT_TIMEOUT_MS = 10_000;
const MAX_DIMENSION = 1600;
const JPEG_QUALITY = 0.82;
/** The pin's dot in the shot, in CSS px, so it reads the same at any device pixel ratio. */
const MARKER_RADIUS = 7;
/** CSS px of page kept around a region bigger than the usual shot. */
const REGION_MARGIN = 40;

const clamp = (n: number, lo: number, hi: number): number => Math.min(Math.max(n, lo), hi);

/**
 * The box to shoot around a pin, in the same coordinates as `pin` and `viewport`.
 * Slid rather than shrunk at an edge, so a pin near the corner sits off-centre in a
 * full-size shot instead of at the middle of a sliver. A region is centred, and widens
 * the shot when it would not fit.
 */
export function pinCrop({ pin, viewport }: { pin: CommentSpot; viewport: Box }): Box {
  const { region } = pin;
  const width = Math.min(Math.max(SHOT_SIZE.width, (region?.width ?? 0) + REGION_MARGIN * 2), viewport.width);
  const height = Math.min(Math.max(SHOT_SIZE.height, (region?.height ?? 0) + REGION_MARGIN * 2), viewport.height);
  const center = commentCenter(pin);
  return {
    x: clamp(center.x - width / 2, viewport.x, viewport.x + viewport.width - width),
    y: clamp(center.y - height / 2, viewport.y, viewport.y + viewport.height - height),
    width,
    height,
  };
}

/**
 * Downscale, let `draw` mark the shot in crop CSS px × `perCssPx`, paint `redactions`
 * (in the crop's coordinates) over everything, and re-encode as JPEG for the anonymous
 * `/f`. Required, not optional, so no shot path can reach an upload without deciding.
 */
export async function encodeShot({
  image,
  crop,
  draw,
  redactions,
}: {
  image: ImageBitmap;
  crop: Box;
  draw: (ctx: CanvasRenderingContext2D, perCssPx: number) => void;
  redactions: readonly Box[];
}): Promise<Blob | null> {
  const scale = Math.min(1, MAX_DIMENSION / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  const perCssPx = canvas.width / crop.width;
  draw(ctx, perCssPx);
  paintRedactions({ ctx, boxes: redactions, crop, perCssPx });
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY));
}

/** Resolves to `run`'s result, or null on rejection or after `timeoutMs`; never rejects. */
export function settleWithin<T>({
  run,
  timeoutMs = SHOT_TIMEOUT_MS,
}: {
  run: () => Promise<T | null>;
  timeoutMs?: number;
}): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), timeoutMs);
  });
  return Promise.race([run().catch(() => null), timeout]).finally(() => clearTimeout(timer));
}

/**
 * Shoot, mark and encode the area around a pin, redactions painted in, ending in a JPEG
 * held in memory: the composer uploads it only when the comment is posted. Never rejects,
 * and gives up after `timeoutMs`.
 */
export function snapshotPin({
  shoot,
  pin,
  viewport,
  color,
  redactions,
  marks,
  timeoutMs,
}: {
  /** The pixels of `crop` with no MarkLayer UI in them, at whatever density the platform gives. */
  shoot: (crop: Box) => Promise<ImageBitmap>;
  pin: CommentSpot;
  /** The visible area, in `pin`'s coordinates; only what the author could see is shot. */
  viewport: Box;
  color: string;
  /** Redaction boxes in `pin`'s coordinates; a throw here drops the shot rather than keeping it bare. */
  redactions: () => Box[];
  /** Drawings to paint back on, since `shoot` leaves them out. In document px; `origin` is where `pin`'s space starts there. */
  marks: { ops: readonly DrawOp[]; origin: { x: number; y: number } };
  timeoutMs?: number;
}): Promise<Blob | null> {
  const crop = pinCrop({ pin, viewport });
  // Marks go on their own transparent canvas first: an eraser stroke is
  // `destination-out`, and on the shot itself it would cut holes in the page.
  const drawMarks = (ctx: CanvasRenderingContext2D, perCssPx: number) => {
    const docX = crop.x + marks.origin.x;
    const docY = crop.y + marks.origin.y;
    const visible = marks.ops.filter((op) => {
      const bounds = opBounds(op);
      // DOM ops have no bounds and paint nothing; text is the one boundless op the canvas draws.
      return bounds ? inView(bounds, docX, docY, crop.width, crop.height) : op.tool === 'text';
    });
    if (!visible.length) return;
    const layer = document.createElement('canvas');
    layer.width = ctx.canvas.width;
    layer.height = ctx.canvas.height;
    const layerCtx = layer.getContext('2d');
    if (!layerCtx) return;
    for (const op of visible) renderOp(layerCtx, op, docX * perCssPx, docY * perCssPx, perCssPx);
    ctx.drawImage(layer, 0, 0);
    // Frees the pixels now: iOS Safari caps canvas memory.
    layer.width = 0;
  };
  const drawPin = (ctx: CanvasRenderingContext2D, perCssPx: number) => {
    const box = commentRect(pin);
    if (box) {
      ctx.lineWidth = REGION_STROKE.width * perCssPx;
      ctx.strokeStyle = color;
      ctx.setLineDash(REGION_STROKE.dash.map((n) => n * perCssPx));
      ctx.strokeRect(
        (box.x - crop.x) * perCssPx,
        (box.y - crop.y) * perCssPx,
        box.width * perCssPx,
        box.height * perCssPx,
      );
      ctx.setLineDash([]);
    }
    ctx.beginPath();
    ctx.arc((pin.x - crop.x) * perCssPx, (pin.y - crop.y) * perCssPx, MARKER_RADIUS * perCssPx, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = 2 * perCssPx;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
  };
  const run = async (): Promise<Blob | null> => {
    if (crop.width < 1 || crop.height < 1) return null;
    const { image, boxes } = await shootRedacted({ shoot: () => shoot(crop), redactions });
    // Page, then marks, then the pin; encodeShot paints redactions over all of it.
    return encodeShot({
      image,
      crop,
      draw: (ctx, perCssPx) => {
        drawMarks(ctx, perCssPx);
        drawPin(ctx, perCssPx);
      },
      redactions: boxes,
    });
  };
  return settleWithin({ run, timeoutMs });
}
