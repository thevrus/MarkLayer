import { describe, expect, test } from 'bun:test';
import { FRAME_MESSAGE } from '../../../shared/frame-protocol';
import { MAX_HOPS, redirectGuardScript } from './redirect-guard';

const SELF = 'https://marklayer.test';

/** Installs the guard on a proxied `https://example.com/a`, then lets the page navigate. */
function install({ active = false, at = '/a' }: { active?: boolean; at?: string } = {}) {
  let onNavigate: (e: object) => void = () => {};
  const posted: Array<{ message: unknown; target: string }> = [];
  const followed: string[] = [];
  const stored = new Map<string, string>();
  const body = redirectGuardScript({ selfOrigin: SELF, baseUrl: new URL('https://example.com/a') }).replace(
    /<\/?script>/g,
    '',
  );
  new Function('window', 'navigator', 'location', 'sessionStorage', 'setTimeout', body)(
    {
      navigation: {
        addEventListener: (_type: string, listener: (e: object) => void) => {
          onNavigate = listener;
        },
      },
      parent: { postMessage: (message: unknown, target: string) => posted.push({ message, target }) },
    },
    { userActivation: { isActive: active } },
    { pathname: at, search: '', replace: (url: string) => followed.push(url) },
    { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => stored.set(k, v) },
    (fn: () => void) => fn(),
  );
  /** Whether the guard stopped the browser from going there itself. */
  const go = (url: string, over: object = {}): boolean => {
    let prevented = false;
    onNavigate({
      cancelable: true,
      hashChange: false,
      formData: null,
      downloadRequest: null,
      navigationType: 'push',
      destination: { url, sameDocument: false },
      preventDefault: () => {
        prevented = true;
      },
      ...over,
    });
    return prevented;
  };
  return { go, posted, followed };
}

const proxied = (url: string) => `${SELF}/proxy?url=${encodeURIComponent(url)}`;

describe('redirectGuardScript', () => {
  test('a redirect on load is followed in place, leaving the share on its page', () => {
    const { go, posted, followed } = install();
    expect(go('https://www.example.com/en?x=1#top')).toBe(true);
    expect(followed).toEqual([proxied('https://www.example.com/en?x=1#top')]);
    expect(posted).toEqual([]);
  });

  test('a navigation the reader caused goes to the viewer, like a link', () => {
    const { go, posted, followed } = install({ active: true });
    expect(go('https://example.com/pricing')).toBe(true);
    expect(posted).toEqual([
      { message: { type: FRAME_MESSAGE.navigate, url: 'https://example.com/pricing' }, target: SELF },
    ]);
    expect(followed).toEqual([]);
  });

  test("a path on our origin is the page's own, not MarkLayer's", () => {
    const { go, followed } = install();
    expect(go(`${SELF}/login`)).toBe(true);
    expect(followed).toEqual([proxied('https://example.com/login')]);
  });

  test.each([
    '/proxy?url=https%3A%2F%2Fexample.com%2Fb',
    '/doc?url=x',
    '/px/example.com/search?q=1',
    '/h/abc/index.html',
  ])('the viewer moving the frame to %s is left alone', (path) => {
    expect(install().go(SELF + path)).toBe(false);
  });

  test.each([
    ['same-document', { destination: { url: 'https://example.com/b', sameDocument: true } }],
    ['a reload', { navigationType: 'reload' }],
    ['back and forward', { navigationType: 'traverse' }],
    ['a posted form', { formData: {} }],
    ['a download', { downloadRequest: '' }],
    ['one that cannot be cancelled', { cancelable: false }],
  ])('%s is left alone', (_, over) => {
    expect(install().go('https://example.com/b', over)).toBe(false);
  });

  test('a page sending itself to its own address stays put', () => {
    const { go, posted, followed } = install();
    expect(go('https://example.com/a')).toBe(true);
    expect([...posted, ...followed]).toEqual([]);
  });

  test('two pages bouncing between each other stop', () => {
    const { go, followed } = install();
    for (let i = 0; i < MAX_HOPS + 3; i++) go(`https://example.com/hop${i}`);
    expect(followed).toHaveLength(MAX_HOPS);
  });

  test('a browser without the Navigation API is left as it was', () => {
    const body = redirectGuardScript({ selfOrigin: SELF, baseUrl: new URL('https://example.com/') });
    expect(() => new Function('window', body.replace(/<\/?script>/g, ''))({})).not.toThrow();
  });
});
