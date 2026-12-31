import { expect, test } from 'bun:test';
import type { AnchorResult } from '../shared/frame-protocol';
import { opAnchorJobs, regionNow } from './anchor-jobs';
import { fromPageFraction, type PageBox, toPageFraction } from './docAnchor';

const DRAWN: PageBox = { left: 10, top: 20, width: 800, height: 1000 };
/** The same page at half the size, as a phone shows it. */
const HALF: PageBox = { left: 5, top: 20, width: 400, height: 500 };

const anchorOn = ({ x, y }: { x: number; y: number }) => ({
  page: 1,
  ...toPageFraction({ box: DRAWN, clientX: x, clientY: y }),
});

const comment = {
  id: 'c',
  x: 410,
  y: 120,
  region: { width: 200, height: 100 },
  pdf: anchorOn({ x: 410, y: 120 }),
  pdfEnd: anchorOn({ x: 210, y: 220 }),
};

const still = { dx: 0, dy: 0, scaleX: 1, scaleY: 1 };

const resolvedOn = (box: PageBox) =>
  new Map<string, AnchorResult>(
    opAnchorJobs({ comments: [comment], site: [], areas: [], selections: [], redacts: [] }).flatMap(({ id, pdf }) =>
      pdf ? [[id, { id, ...still, ...fromPageFraction({ box, anchor: pdf }), strategy: 'page' }]] : [],
    ),
  );

test('a region on a document keeps covering the same part of the page at another size', () => {
  const at = (box: PageBox) => regionNow({ op: comment, resolved: resolvedOn(box) });
  expect(at(DRAWN)?.width).toBeCloseTo(200);
  expect(at(DRAWN)?.height).toBeCloseTo(100);
  expect(at(HALF)?.width).toBeCloseTo(100);
  expect(at(HALF)?.height).toBeCloseTo(50);
});

test('a region on a web page scales with its element, and holds its stored size until the page answers', () => {
  const op = { id: 'w', region: { width: 200, height: 100 } };
  expect(regionNow({ op, resolved: new Map() })).toEqual(op.region);
  const scaled: AnchorResult = { id: 'w', x: 0, y: 0, ...still, scaleX: 0.5, strategy: 'primary' };
  expect(regionNow({ op, resolved: new Map([['w', scaled]]) })).toEqual({ width: 100, height: 100 });
});
