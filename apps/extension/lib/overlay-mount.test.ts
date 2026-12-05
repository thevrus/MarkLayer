import { afterEach, expect, test } from 'bun:test';
import { scrollTick } from './host-mutations';
import { mountOverlay, OVERLAY_TAG } from './overlay-mount';

const html = document.documentElement;
const frames = async (n: number) => {
  for (let i = 0; i < n; i++) await new Promise((resolve) => requestAnimationFrame(resolve));
};

let unmount: (() => void) | undefined;

function mount() {
  const host = document.createElement(OVERLAY_TAG);
  document.body.appendChild(host);
  const container = document.createElement('div');
  host.attachShadow({ mode: 'open' }).append(container);
  unmount = mountOverlay({ container, app: null });
}

afterEach(() => {
  unmount?.();
  for (const el of document.querySelectorAll(OVERLAY_TAG)) el.remove();
  html.style.zoom = '';
  html.className = '';
});

test('a page zoom on <html> tells anchored marks their geometry moved', async () => {
  mount();
  const before = scrollTick.peek();
  html.style.zoom = '1.5';
  await frames(2);
  expect(scrollTick.peek()).toBeGreaterThan(before);
});

test('class churn on <html> that leaves the zoom alone does not re-render marks', async () => {
  mount();
  const before = scrollTick.peek();
  html.className = 'menu-open';
  await frames(2);
  expect(scrollTick.peek()).toBe(before);
});
