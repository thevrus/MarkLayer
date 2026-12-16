import { afterAll, expect, test } from 'bun:test';
import { GlobalRegistrator } from '@happy-dom/global-registrator';

GlobalRegistrator.register({ url: 'https://marklayer.test/s/room' });
const { belowCropFilter, cropAssets, pageBackdrop, shotCrop } = await import('./frameShot');

afterAll(async () => {
  await GlobalRegistrator.unregister();
});

test("a pin shot keeps a dark page's own background, so its light text stays readable", () => {
  document.head.innerHTML = '<style>html{background:#222;color:#fff}</style>';
  expect(pageBackdrop(document)).toBe(getComputedStyle(document.documentElement).backgroundColor);
  expect(pageBackdrop(document)).not.toBe('#ffffff');
});

test('a page that paints no background is shot on white', () => {
  document.head.innerHTML = '';
  expect(pageBackdrop(document)).toBe('#ffffff');
});

test('a crop overhanging the right edge slides back inside the root instead of missing the canvas', () => {
  const crop = { x: 900, y: 40, width: 800, height: 500 };
  expect(shotCrop({ crop, rootWidth: 1000 })).toEqual({ x: 200, y: 40, width: 800, height: 500 });
});

test('a crop wider than the root shrinks to the root, and a negative origin clamps to zero', () => {
  const crop = { x: -20, y: 0, width: 800, height: 500 };
  expect(shotCrop({ crop, rootWidth: 600 })).toEqual({ x: 0, y: 0, width: 600, height: 500 });
});

function mustQuery(selector: string): Element {
  const el = document.querySelector(selector);
  if (!el) throw new Error(`no element matches ${selector}`);
  return el;
}

/** Give an element a document-space box, viewport-relative at scroll 0 as the test DOM sits. */
function box(el: Element, top: number, height = 100) {
  const rect = new DOMRect(0, top, 800, height);
  el.getBoundingClientRect = () => rect;
  return el;
}

test('the clone drops what sits wholly below the crop and keeps what the crop depends on', () => {
  document.body.innerHTML =
    '<div id="above"></div><div id="wrap"><img id="in" src="/in.png"></div><div id="below"><img id="out" src="/out.png"></div>';
  const above = box(mustQuery('#above'), 0, 50);
  // The wrapper's own box sits below the crop, but its image overflows up into it:
  // the chain has to survive for the image to be shot at all.
  const wrap = box(mustQuery('#wrap'), 9000);
  const inner = box(mustQuery('#in'), 2000, 100);
  const below = box(mustQuery('#below'), 9000);
  const out = box(mustQuery('#out'), 9100);

  const crop = { x: 0, y: 2000, width: 800, height: 500 };
  const filter = belowCropFilter({ root: document.documentElement, crop });

  // Above the halo: kept, because removing it would shift the crop's slice upward.
  expect(filter(above)).toBe(true);
  expect(filter(wrap)).toBe(true);
  expect(filter(inner)).toBe(true);
  expect(filter(below)).toBe(false);
  expect(filter(out)).toBe(false);
  expect(filter(document.createTextNode('words'))).toBe(true);
});

test('only the assets the crop paints are fetched; the rest of the page is a placeholder', () => {
  document.body.innerHTML = '<img id="in" src="/in.png"><img id="out" src="/out.png">';
  box(mustQuery('#in'), 2000, 100);
  box(mustQuery('#out'), 9100);

  const crop = { x: 0, y: 2000, width: 800, height: 500 };
  const assets = [...cropAssets({ root: document.documentElement, crop })];
  expect(assets.some((url) => url.endsWith('/in.png'))).toBe(true);
  expect(assets.some((url) => url.endsWith('/out.png'))).toBe(false);
});
