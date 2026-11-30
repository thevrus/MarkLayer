import { describe, expect, test } from 'bun:test';
import routes from '@site/data/routes.json';
import { sitePages } from './site-pages';
import { unsupported } from './test-d1';
import { FakeExecutionContext, fakeEnv } from './test-env';

const ASSETS: Record<string, { body: string; type: string }> = {
  '/vs/bugherd': { body: '<html>page</html>', type: 'text/html' },
  '/vs/bugherd.md': { body: '# BugHerd vs MarkLayer', type: 'text/markdown' },
  '/about': { body: '<html>about</html>', type: 'text/html' },
};

const assets: Fetcher = {
  fetch: async (input: RequestInfo | URL) => {
    const { pathname } = new URL(input instanceof Request ? input.url : input);
    const hit = ASSETS[pathname];
    return hit
      ? new Response(hit.body, { headers: { 'Content-Type': hit.type } })
      : new Response('not found', { status: 404 });
  },
  connect: unsupported,
};

const get = (path: string, accept?: string) =>
  sitePages.request(
    path,
    { headers: accept ? { Accept: accept } : {} },
    fakeEnv({ ASSETS: assets }),
    new FakeExecutionContext(),
  );

describe('site pages', () => {
  test('an agent asking for text/markdown gets the twin', async () => {
    const res = await get('/vs/bugherd', 'text/markdown, text/html;q=0.9');
    expect(res.headers.get('Content-Type')).toStartWith('text/markdown');
    expect(await res.text()).toBe('# BugHerd vs MarkLayer');
    expect(res.headers.get('Vary')).toBe('Accept');
  });

  test('a browser gets the HTML, cacheable, since _headers no longer reach it', async () => {
    const res = await get('/vs/bugherd', 'text/html,*/*;q=0.8');
    expect(await res.text()).toBe('<html>page</html>');
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=3600');
    expect(res.headers.get('Vary')).toBe('Accept');
  });

  test('a page with no twin answers markdown requests with its HTML', async () => {
    const res = await get('/about', 'text/markdown');
    expect(await res.text()).toBe('<html>about</html>');
  });

  test('wrangler.jsonc runs the Worker first on every routes.json page and tree', async () => {
    // Drift is silent: a missing entry serves straight from assets and never negotiates.
    const jsonc = await Bun.file(new URL('../wrangler.jsonc', import.meta.url)).text();
    const list = /"run_worker_first"\s*:\s*\[([^\]]*)\]/.exec(jsonc)?.[1] ?? '';
    const entries = new Set([...list.matchAll(/"([^"]+)"/g)].map((m) => m[1]));
    const missing = [...routes.pages, ...routes.trees.map((t) => `${t}/*`)].filter((p) => !entries.has(p));
    expect(missing).toEqual([]);
  });
});
