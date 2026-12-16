import { afterEach, describe, expect, test } from 'bun:test';
import { addProjectPage, inputPageUrl, projectId, projectPages } from './projects';

const realFetch = globalThis.fetch;
const realWindow = globalThis.window;
const setWindow = (value: unknown) =>
  Object.defineProperty(globalThis, 'window', { value, configurable: true, writable: true });

afterEach(() => {
  globalThis.fetch = realFetch;
  setWindow(realWindow);
  projectId.value = null;
  projectPages.value = [];
});

describe('inputPageUrl', () => {
  test.each([
    '......',
    '======',
    'not a url',
    'example',
    'https://',
    'ftp://example.com/x',
    'https://192.168.0.1/x',
    'https://[::1]',
    'https://[fe80::1]',
  ])('refuses junk: %s', (raw) => {
    expect(inputPageUrl(raw)).toBeNull();
  });

  test.each([
    ['example.com', 'https://example.com'],
    ['https://example.com/a?b=1', 'https://example.com/a?b=1'],
    ['sub.example.co.uk/path', 'https://sub.example.co.uk/path'],
    ['http://8.8.8.8/x', 'http://8.8.8.8/x'],
    ['https://[2001:db8::1]', 'https://[2001:db8::1]'],
    ['https://[2001:db8::1]/a?b=1', 'https://[2001:db8::1]/a?b=1'],
    ['example.com.', 'https://example.com.'],
    ['https://example.com./x', 'https://example.com./x'],
  ])('accepts a real address: %s', (raw, expected) => {
    expect(inputPageUrl(raw)).toBe(expected);
  });
});

// The server caps a project at MAX_PAGES_PER_PROJECT and answers 400 past it, so an
// uncapped client sent every further add to that wall — room created, save refused,
// "Failed to save project" — on every retry.
describe('addProjectPage at the page cap', () => {
  test('refuses before creating a room or saving anything', async () => {
    let fetches = 0;
    globalThis.fetch = Object.assign(
      async () => {
        fetches++;
        return new Response(JSON.stringify({ ok: true }), { headers: { 'content-type': 'application/json' } });
      },
      { preconnect: realFetch.preconnect },
    );
    setWindow({
      innerWidth: 1200,
      location: { href: 'http://localhost/p/p1' },
      history: { replaceState: () => {} },
    });
    projectId.value = 'p1';
    projectPages.value = Array.from({ length: 50 }, (_, i) => ({ id: `page-${i}`, url: null, width: null, ops: [] }));

    expect(await addProjectPage('https://example.com/new')).toBeNull();
    expect(fetches).toBe(0);
    expect(projectPages.value).toHaveLength(50);
  });
});
