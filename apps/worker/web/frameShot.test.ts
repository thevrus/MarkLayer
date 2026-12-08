import { afterAll, expect, test } from 'bun:test';
import { GlobalRegistrator } from '@happy-dom/global-registrator';

GlobalRegistrator.register({ url: 'https://marklayer.test/s/room' });
const { pageBackdrop } = await import('./frameShot');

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
