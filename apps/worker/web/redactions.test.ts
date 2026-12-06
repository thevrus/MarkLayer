import { describe, expect, test } from 'bun:test';
import type { RedactOp } from '@ext/lib/types';
import { placeOnPage, redactionBoxes } from './redactions';

const redact = (over: Partial<RedactOp> = {}): RedactOp => ({
  id: 'r1',
  tool: 'redact',
  color: '#111111',
  lineWidth: 0,
  startX: 10,
  startY: 20,
  endX: 110,
  endY: 60,
  ts: 1,
  ...over,
});
const at = (strategy: 'primary' | null) => () => ({ x: 5, y: 6, width: 7, height: 8, strategy });

describe('redactionBoxes', () => {
  // The phone layout shows the same customer data: a desktop redaction must still cover it there.
  test('places a desktop redaction while the view is mobile', () => {
    expect(redactionBoxes({ ops: [redact()], device: 'mobile', place: at('primary') })).toEqual([
      { x: 5, y: 6, width: 7, height: 8 },
    ]);
  });

  test('refuses a redaction from another device that no anchor carries here', () => {
    expect(() => redactionBoxes({ ops: [redact({ device: 'desktop' })], device: 'mobile', place: at(null) })).toThrow();
  });

  test('keeps an unanchored redaction on the device it was drawn on, at its stored place', () => {
    expect(redactionBoxes({ ops: [redact({ device: 'tablet' })], device: 'tablet', place: at(null) })).toHaveLength(1);
  });
});

describe('placeOnPage', () => {
  /** One page laid out `pageWidth` wide at the frame's left, keeping the source's aspect ratio. */
  const pageResolver =
    ({ pageWidth, aspect }: { pageWidth: number; aspect: number }) =>
    (a: { page: number; x: number; y: number }) => ({ x: a.x * pageWidth, y: a.y * pageWidth * aspect });

  // Drawn at 1400 over an 800px image shown at natural size: x 0.25..0.5, y 0.1..0.2 of the page.
  const imageOp = redact({
    startX: 200,
    startY: 50,
    endX: 400,
    endY: 100,
    captureViewport: { width: 1400, height: 900 },
    pdf: { page: 1, x: 0.25, y: 0.1 },
    pdfEnd: { page: 1, x: 0.5, y: 0.2 },
  });

  // An image never upscales: on a 390 frame it shows 390 wide, not 390/1400 of what it was.
  test('places a never-upscaled image box exactly at another frame width', () => {
    const resolve = pageResolver({ pageWidth: 390, aspect: 500 / 800 });
    expect(placeOnPage({ op: imageOp, resolve, frameWidth: 390 })).toEqual({
      x: 97.5,
      y: 24.375,
      width: 97.5,
      height: 24.375,
      strategy: 'page',
    });
  });

  test('keeps an image narrower than both frames at its natural size', () => {
    const resolve = pageResolver({ pageWidth: 800, aspect: 500 / 800 });
    const placed = placeOnPage({ op: imageOp, resolve, frameWidth: 1000 });
    expect([placed.width, placed.height]).toEqual([200, 50]);
  });

  // A PDF fits the frame minus its scrollbar: 1500 inner is a 1485 page.
  test('places a PDF box by its page, not by the frame width', () => {
    const op = redact({
      captureViewport: { width: 375, height: 700 },
      pdf: { page: 2, x: 0.1, y: 0.1 },
      pdfEnd: { page: 2, x: 0.3, y: 0.15 },
    });
    const placed = placeOnPage({ op, resolve: pageResolver({ pageWidth: 1485, aspect: 1.294 }), frameWidth: 1500 });
    expect(placed.width).toBeCloseTo(297, 6);
    expect(placed.strategy).toBe('page');
  });

  test('refuses an old box with no second corner at a width it was not drawn at', () => {
    const op = redact({ device: 'mobile', captureViewport: { width: 375, height: 700 }, pdf: { page: 1, x: 0, y: 0 } });
    const placed = placeOnPage({ op, resolve: pageResolver({ pageWidth: 1485, aspect: 1 }), frameWidth: 1500 });
    expect(placed.strategy).toBeNull();
    expect(() => redactionBoxes({ ops: [op], device: 'desktop', place: () => placed })).toThrow();
  });

  test('keeps an old box at the width it was drawn at', () => {
    const op = redact({ captureViewport: { width: 1500, height: 900 }, pdf: { page: 1, x: 0, y: 0 } });
    const placed = placeOnPage({ op, resolve: () => undefined, frameWidth: 1500 });
    expect(placed).toEqual({ x: 10, y: 20, width: 100, height: 40, strategy: 'page' });
  });
});
