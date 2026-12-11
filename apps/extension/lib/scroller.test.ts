import { afterEach, expect, test } from 'bun:test';
import { findPageScroller, scrollOffset, scrollPageBy, watchFrameScrolls } from './scroller';

afterEach(() => {
  document.body.innerHTML = '';
  // The scroller is remembered per document, which every other test file shares.
  findPageScroller(document);
});

/** A page that renders itself in a full-size iframe, the way a design export's device switcher does. */
function framedPage(): { frame: HTMLIFrameElement; inner: Window } {
  const frame = document.createElement('iframe');
  document.body.appendChild(frame);
  const inner = frame.contentWindow;
  if (!inner) throw new Error('no frame window');
  Object.defineProperty(frame, 'clientHeight', { value: window.innerHeight });
  Object.defineProperty(inner.document.documentElement, 'scrollHeight', { value: window.innerHeight * 4 });
  return { frame, inner };
}

test('a page that scrolls inside a full-size iframe reports that scroll as its own', () => {
  const { frame, inner } = framedPage();
  expect(findPageScroller(document)).toBe(frame);
  scrollPageBy(window, 0, 600);
  expect(inner.scrollY).toBe(600);
  expect(scrollOffset(window).y).toBe(600);
});

test('a scroll inside the frame reaches the page, though it never bubbles out of it', () => {
  const { frame, inner } = framedPage();
  let heard = 0;
  watchFrameScrolls({ doc: document, onScroll: () => heard++ });
  inner.scrollTo(0, 300);
  inner.dispatchEvent(new Event('scroll'));
  expect(heard).toBe(1);
  expect(findPageScroller(document)).toBe(frame);
  expect(scrollOffset(window).y).toBe(300);
});
