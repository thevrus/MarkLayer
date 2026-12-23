import { afterAll, expect, test } from 'bun:test';
import { GlobalRegistrator } from '@happy-dom/global-registrator';

GlobalRegistrator.register({ url: 'https://marklayer.test/s/room' });
const { timelineFor } = await import('./ScrollPlane');

class FakeTimeline {
  source: Element | null;
  constructor({ source }: { source: Element }) {
    this.source = source;
  }
}

Object.defineProperty(globalThis, 'ScrollTimeline', { value: FakeTimeline, configurable: true });
Object.defineProperty(document, 'scrollingElement', { value: document.documentElement, configurable: true });
afterAll(async () => {
  Reflect.deleteProperty(globalThis, 'ScrollTimeline');
  await GlobalRegistrator.unregister();
});

test('the same scroller keeps its clock, so a scroll does not restart the animation', () => {
  const first = timelineFor({ win: window, current: null, reported: 0 });
  expect(first?.source).toBe(document.documentElement);
  expect(timelineFor({ win: window, current: first, reported: 0 })).toBe(first);
});

test('a page scrolled by an element this side never found gets no clock, or its marks would freeze', () => {
  const first = timelineFor({ win: window, current: null, reported: 0 });
  expect(timelineFor({ win: window, current: first, reported: 600 })).toBeNull();
});
