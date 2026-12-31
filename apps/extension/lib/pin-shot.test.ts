import { afterEach, describe, expect, mock, spyOn, test } from 'bun:test';
import { type Box, pinCrop, snapshotPin } from './pin-shot';
import type { DrawOp } from './types';

const viewport = { x: 0, y: 1000, width: 1280, height: 720 };

describe('pinCrop', () => {
  // The shot is only of what the author could see: a box past the edge would show page they never looked at.
  test('slides the box inside the visible area at an edge, keeping the pin in it', () => {
    const pin = { x: 1270, y: 1005 };
    const crop = pinCrop({ pin, viewport });
    expect(crop.x + crop.width).toBe(viewport.x + viewport.width);
    expect(crop.y).toBe(viewport.y);
    expect(pin.x).toBeGreaterThanOrEqual(crop.x);
    expect(pin.y).toBeLessThanOrEqual(crop.y + crop.height);
  });

  test('widens to hold a region bigger than the usual shot', () => {
    const crop = pinCrop({ pin: { x: 1100, y: 1050, region: { width: 1000, height: 600 } }, viewport });
    expect(crop.x).toBeLessThan(100);
    expect(crop.x + crop.width).toBeGreaterThan(1100);
    expect(crop.y).toBeLessThan(1050);
    expect(crop.y + crop.height).toBeGreaterThan(1650);
  });

  test('never asks for more than the viewport holds', () => {
    const crop = pinCrop({ pin: { x: 150, y: 1200 }, viewport: { x: 0, y: 1000, width: 375, height: 300 } });
    expect(crop).toEqual({ x: 0, y: 1000, width: 375, height: 300 });
  });
});

const CTX_METHODS = [
  'save',
  'restore',
  'setTransform',
  'beginPath',
  'closePath',
  'moveTo',
  'lineTo',
  'arc',
  'fill',
  'stroke',
  'strokeRect',
  'fillRect',
  'drawImage',
];

/** happy-dom has no 2D context: records each canvas's calls by creation order (0 is the shot, 1 the marks layer). */
function fakeCanvases() {
  const calls: { canvas: number; op: string; args: unknown[]; composite: unknown }[] = [];
  const canvases: HTMLCanvasElement[] = [];
  const createElement = document.createElement.bind(document);
  spyOn(document, 'createElement').mockImplementation(() => {
    const index = canvases.length;
    const canvas = createElement('canvas');
    const ctx: Record<string, unknown> = { canvas, globalCompositeOperation: 'source-over' };
    for (const op of CTX_METHODS) {
      ctx[op] = (...args: unknown[]) =>
        calls.push({ canvas: index, op, args, composite: ctx.globalCompositeOperation });
    }
    Object.defineProperty(canvas, 'getContext', { value: () => ctx });
    Object.defineProperty(canvas, 'toBlob', { value: (done: (b: Blob) => void) => done(new Blob(['jpeg'])) });
    canvases.push(canvas);
    return canvas;
  });
  const on = (canvas: number, op: string) => calls.filter((c) => c.canvas === canvas && c.op === op);
  const at = (canvas: number, op: string) => calls.findIndex((c) => c.canvas === canvas && c.op === op);
  const marksDraw = () => calls.findIndex((c) => c.canvas === 0 && c.op === 'drawImage' && c.args[0] === canvases[1]);
  return { calls, canvases, on, at, marksDraw };
}

afterEach(() => {
  mock.restore();
});

const rectOp = (over: Partial<Extract<DrawOp, { tool: 'rectangle' }>> = {}): DrawOp => ({
  id: 'rect',
  tool: 'rectangle',
  color: '#ff0000',
  lineWidth: 2,
  startX: 100,
  startY: 1200,
  endX: 200,
  endY: 1300,
  ...over,
});

// The composer shows a placeholder while this is pending, so it must always settle, and never throw.
describe('snapshotPin', () => {
  const base = {
    pin: { x: 10, y: 1010 },
    viewport,
    color: '#f43f5e',
    redactions: () => [],
    marks: { ops: [], origin: { x: 0, y: 0 } },
  };

  test('settles to no screenshot when the capture fails', async () => {
    const shot = snapshotPin({ ...base, shoot: () => Promise.reject(new Error('no capture')) });
    expect(await shot).toBeNull();
  });

  test('gives up on a capture that never answers', async () => {
    const shot = snapshotPin({ ...base, shoot: () => new Promise(() => {}), timeoutMs: 5 });
    expect(await shot).toBeNull();
  });
});

// A scrolled page: `pin` and `viewport` are viewport px, the marks document px 1000 further down.
describe('snapshotPin with marks', () => {
  const shootWith = ({ ops, redactions = () => [] }: { ops: DrawOp[]; redactions?: () => Box[] }) =>
    snapshotPin({
      pin: { x: 400, y: 360 },
      viewport: { x: 0, y: 0, width: 1280, height: 720 },
      color: '#f43f5e',
      shoot: async () => ({ width: 1600, height: 1000, close() {} }),
      marks: { ops, origin: { x: 0, y: 1000 } },
      redactions,
    });
  const away = rectOp({ id: 'away', startY: 5000, endY: 5100 });

  test('draws a mark at its place in the shot when the page is scrolled, and culls marks outside the crop', async () => {
    const fake = fakeCanvases();
    expect(await shootWith({ ops: [rectOp(), away] })).toBeInstanceOf(Blob);
    // Crop {0,110,800,500} at 2 device px per CSS px: doc (100,1200) lands at (200,180)px, sized 200x200.
    expect(fake.on(1, 'strokeRect').map((c) => c.args)).toEqual([[200, 180, 200, 200]]);
    // Over the page's pixels, under the pin dot.
    expect(fake.marksDraw()).toBeGreaterThan(fake.at(0, 'drawImage'));
    expect(fake.at(0, 'arc')).toBeGreaterThan(fake.marksDraw());
  });

  test('an eraser stroke composites only on the marks layer, never on the page image', async () => {
    const fake = fakeCanvases();
    const eraser: DrawOp = {
      id: 'erase',
      tool: 'eraser',
      color: '#000000',
      lineWidth: 8,
      points: [
        { x: 100, y: 1200 },
        { x: 150, y: 1250 },
        { x: 200, y: 1200 },
      ],
      compositeOperation: 'destination-out',
    };
    expect(await shootWith({ ops: [eraser] })).toBeInstanceOf(Blob);
    expect(fake.on(1, 'fill').map((c) => c.composite)).toEqual(['destination-out']);
    expect(fake.calls.some((c) => c.canvas === 0 && c.composite === 'destination-out')).toBe(false);
    expect(fake.marksDraw()).toBeGreaterThan(fake.at(1, 'fill'));
  });

  test('paints redactions after the marks, so a mark cannot show what a redaction covers', async () => {
    const fake = fakeCanvases();
    const redactions = () => [{ x: 90, y: 200, width: 50, height: 20 }];
    expect(await shootWith({ ops: [rectOp()], redactions })).toBeInstanceOf(Blob);
    expect(fake.on(0, 'fillRect').map((c) => c.args)).toContainEqual([180, 180, 100, 40]);
    expect(fake.marksDraw()).toBeGreaterThanOrEqual(0);
    expect(fake.at(0, 'fillRect')).toBeGreaterThan(fake.marksDraw());
  });

  test('makes no marks canvas when no mark falls in the crop', async () => {
    const fake = fakeCanvases();
    expect(await shootWith({ ops: [away] })).toBeInstanceOf(Blob);
    expect(fake.canvases).toHaveLength(1);
  });
});
