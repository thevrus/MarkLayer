import { describe, expect, test } from 'bun:test';
import { currentPage, pageScrollTop, parsePageInput } from './doc-pages';

const stack = ({ count, height }: { count: number; height: number }) =>
  Array.from({ length: count }, (_, i) => ({ top: 12 + i * (height + 24), width: 1000, height }));

/** Where the browser stops, so a jump near the end lands short of the page's top. */
const land = ({ pages, page, viewHeight }: { pages: ReturnType<typeof stack>; page: number; viewHeight: number }) => {
  const last = pages[pages.length - 1] ?? { top: 0, width: 0, height: 0 };
  return Math.min(pageScrollTop({ pages, page }) ?? 0, Math.max(0, last.top + last.height + 12 - viewHeight));
};

describe('document pages', () => {
  // Tall pages, slides, and slides so short that several share the frame.
  test.each([2000, 900, 200])('a jump to any page reads as that page (%p px tall)', (height) => {
    const pages = stack({ count: 12, height });
    for (let page = 1; page <= 12; page++) {
      const scrollY = land({ pages, page, viewHeight: 1000 });
      expect(currentPage({ pages, scrollY, viewHeight: 1000, target: page })).toBe(page);
    }
  });

  test('scrolling past the jumped-to page lets go of it', () => {
    const pages = stack({ count: 12, height: 2000 });
    const scrollY = pageScrollTop({ pages, page: 7 }) ?? 0;
    expect(currentPage({ pages, scrollY, viewHeight: 1000, target: 3 })).toBe(7);
  });

  test('scrolling by hand counts from the first page to the last', () => {
    const pages = stack({ count: 12, height: 200 });
    expect(currentPage({ pages, scrollY: 0, viewHeight: 1000, target: null })).toBe(1);
    const end = land({ pages, page: 12, viewHeight: 1000 });
    expect(currentPage({ pages, scrollY: end, viewHeight: 1000, target: null })).toBe(12);
  });

  test('typed page numbers are held to the document', () => {
    expect(parsePageInput({ text: ' 42 ', count: 378 })).toBe(42);
    expect(parsePageInput({ text: '9999', count: 378 })).toBe(378);
    expect(parsePageInput({ text: '0', count: 378 })).toBe(1);
    expect(parsePageInput({ text: '', count: 378 })).toBeNull();
    expect(parsePageInput({ text: '4.5', count: 378 })).toBeNull();
  });
});
