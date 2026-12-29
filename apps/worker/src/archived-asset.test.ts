import { describe, expect, test } from 'bun:test';
import { archivedAsset } from '../shared/build-assets';
import { proxy } from './proxy';
import { unsupported } from './test-d1';
import { FakeBucket, FakeExecutionContext, FakeObject, fakeEnv } from './test-env';

const missing = { fetch: async () => new Response(null, { status: 404 }), connect: unsupported };

function ask({ path, get }: { path: string; get: (key: string) => Promise<R2ObjectBody | null> }) {
  return proxy.request(
    path,
    {},
    fakeEnv({ ASSETS: missing, OG_BUCKET: new FakeBucket({ get }) }),
    new FakeExecutionContext(),
  );
}

test.each([
  '/assets/main-yOgnaJPo.js',
  '/assets/DemoCrew-rq--NLkO.js',
  '/assets/style-z4KfTcUo.css',
  '/_astro/SiteHeader.CPl85hMr.css',
  '/_astro/DocsSearch.astro_astro_type_script_index_0_lang.LQXWvr0C.js',
  '/widget/app-DlZN1Bg3.js',
])('%s is archived', (path) => {
  expect(archivedAsset(path)?.key).toBe(`build${path}`);
});

test.each(['/widget.js', '/s/abc', '/assets/app.css', '/assets/../og/x-12345678.js', '/fonts/geist-latin.woff2'])(
  '%s is not',
  (path) => {
    expect(archivedAsset(path)).toBeNull();
  },
);

describe('a hashed file this version did not ship', () => {
  test('comes from the archive, as something a browser will run', async () => {
    const data = new TextEncoder().encode('boot()');
    const get = async () => new FakeObject({ data, contentType: 'application/octet-stream' });
    const res = await ask({ path: '/assets/main-yOgnaJPo.js', get });
    expect(res.status).toBe(200);
    // A module script is refused unless its type is JavaScript.
    expect(res.headers.get('Content-Type')).toBe('text/javascript');
    expect(await res.text()).toBe('boot()');
  });

  test('never deployed: still a 404', async () => {
    const keys: string[] = [];
    const get = async (key: string) => {
      keys.push(key);
      return null;
    };
    expect((await ask({ path: '/assets/main-yOgnaJPo.js', get })).status).toBe(404);
    expect(keys).toEqual(['build/assets/main-yOgnaJPo.js']);
  });

  test('storage down: a 404, not a 500', async () => {
    const get = async () => {
      throw new Error('R2 unavailable');
    };
    expect((await ask({ path: '/assets/main-yOgnaJPo.js', get })).status).toBe(404);
  });
});
