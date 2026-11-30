import { describe, expect, test } from 'bun:test';
import { parseHostedPath } from '@marklayer/brand/links';
import { MAX_SITE_BYTES, MAX_SITE_FILE_BYTES, MAX_SITE_FILES } from '@marklayer/types/uploads';
import { hostedPageRoutes } from './hosted-page';
import { pickEntryPage, planSite, siteContentType, sitePath, storeSite } from './site-bundle';
import { fakeDb, migratedSqlite, SqliteD1 } from './test-d1';
import { FakeBucket, FakeBudget, FakeExecutionContext, FakeObject, fakeEnv } from './test-env';
import { buildZip, type TestZipEntry } from './test-zip';
import { readZipDirectory, type ZipEntry } from './zip';

const PAGE =
  '<!doctype html><html><head><link rel="stylesheet" href="/css/site.css"></head><body><a href="/about.html">About</a><img src="img/a.png"></body></html>';

/** R2 as a map, enough for a bundle to be written and read back. */
function memoryBucket() {
  const objects = new Map<string, { data: Uint8Array<ArrayBuffer>; contentType: string }>();
  const bucket = new FakeBucket({
    put: async (key, value, options) => {
      if (!(value instanceof Uint8Array)) throw new Error('test bucket takes bytes');
      const meta = options?.httpMetadata;
      const contentType = meta && !(meta instanceof Headers) ? (meta.contentType ?? '') : '';
      objects.set(key, { data: new Uint8Array(value), contentType });
      return new FakeObject({ data: new Uint8Array(0), contentType });
    },
    get: async (key: string) => {
      const found = objects.get(key);
      return found ? new FakeObject(found) : null;
    },
    delete: async (keys) => {
      for (const key of typeof keys === 'string' ? [keys] : keys) objects.delete(key);
    },
  });
  return { bucket, objects };
}

async function upload(entries: TestZipEntry[]) {
  const { bucket, objects } = memoryBucket();
  const env = fakeEnv({ FILE_BUCKET: bucket, DB: fakeDb() });
  const result = await storeSite({ env, zip: await buildZip(entries) });
  return { result, objects, env };
}

const plan = async (entries: TestZipEntry[]) => {
  const directory = readZipDirectory({ bytes: await buildZip(entries), maxEntries: 5000 });
  if ('status' in directory) throw new Error(directory.message);
  return planSite(directory.entries);
};
const declared = (name: string, size: number): ZipEntry => ({
  name,
  method: 8,
  compressedSize: 10,
  size,
  offset: 0,
  symlink: false,
});

describe('sitePath', () => {
  test('a name that climbs, starts at a root or hides a control byte refuses the archive', () => {
    for (const name of ['../x.html', 'a/../../x.html', 'a\\..\\x.html', '/etc/x.html', 'C:\\x.html', 'a\0.html']) {
      expect(sitePath(name)).toBe('unsafe');
    }
  });

  test('junk a packer adds is left out; an ordinary name is kept, normalised', () => {
    for (const name of ['__MACOSX/site/._index.html', '.DS_Store', 'site/.git/config', 'img/', 'img/Thumbs.db']) {
      expect(sitePath(name)).toBeNull();
    }
    expect(sitePath('site\\img\\a b.png')).toBe('site/img/a b.png');
    expect(sitePath('./a//b.css')).toBe('a/b.css');
    // NFD from a macOS zip and NFC from a typed link have to be one key.
    expect(sitePath('cafe\u0301.html')).toBe('caf\u00e9.html');
  });

  test('every kept path survives the trip through its URL', () => {
    for (const path of ['index.html', 'img/a b.png', 'caf\u00e9/100%.css', 'a/b/c#d?.js']) {
      expect(sitePath(path)).toBe(path);
      const url = `/h/${'a'.repeat(21)}/${path.split('/').map(encodeURIComponent).join('/')}`;
      expect(parseHostedPath(url)?.path).toBe(path);
    }
  });
});

describe('pickEntryPage', () => {
  test('follows the documented order', () => {
    expect(pickEntryPage(['about.html', 'index.html', 'docs/index.html'])).toBe('index.html');
    expect(pickEntryPage(['design.html', 'css/a.css', 'pages/more.html'])).toBe('design.html');
    expect(pickEntryPage(['a.html', 'b.html', 'z/index.html', 'dist/index.html'])).toBe('dist/index.html');
    expect(pickEntryPage(['src/a.css', 'out/pages/home.html'])).toBe('out/pages/home.html');
    expect(pickEntryPage(['a.html', 'b.html'])).toBeUndefined();
    expect(pickEntryPage(['a.css', 'b.png'])).toBeUndefined();
  });
});

describe('planSite', () => {
  test('one wrapping folder is stripped, with macOS junk beside it ignored', async () => {
    const planned = await plan([
      { name: 'My Design/index.html', data: PAGE },
      { name: 'My Design/css/site.css', data: 'a{}' },
      { name: '__MACOSX/My Design/._index.html', data: 'x' },
      { name: 'My Design/.DS_Store', data: 'x' },
    ]);
    if ('status' in planned) throw new Error(planned.message);
    expect(planned.files.map((f) => f.path).sort()).toEqual(['css/site.css', 'index.html']);
    expect(planned.page.path).toBe('index.html');
  });

  test('types come from the allowlist; anything else, and a symlink, is not stored', async () => {
    const planned = await plan([
      { name: 'index.html', data: PAGE },
      { name: 'run.php', data: '<?php' },
      { name: 'tool.exe', data: 'MZ' },
      { name: 'noext', data: 'x' },
      { name: 'link.css', data: '/etc/passwd', mode: 0o120777 },
      { name: 'logo.SVG', data: '<svg/>' },
    ]);
    if ('status' in planned) throw new Error(planned.message);
    expect(planned.files.map((f) => [f.path, f.contentType])).toEqual([
      ['index.html', 'text/html'],
      ['logo.SVG', 'image/svg+xml'],
    ]);
    expect(siteContentType('a.b/c')).toBeUndefined();
  });

  test('caps hold on declared sizes before anything is unpacked', () => {
    const index = declared('index.html', 100);
    expect(planSite([index, declared('big.png', MAX_SITE_FILE_BYTES + 1)])).toMatchObject({ status: 413 });
    const pile = Array.from({ length: 4 }, (_, i) => declared(`v${i}.mp4`, MAX_SITE_FILE_BYTES));
    expect(MAX_SITE_FILE_BYTES * 4).toBeGreaterThan(MAX_SITE_BYTES);
    expect(planSite([index, ...pile])).toMatchObject({ status: 413 });
    const many = Array.from({ length: MAX_SITE_FILES }, (_, i) => declared(`i${i}.png`, 1));
    expect(planSite([index, ...many])).toMatchObject({ status: 413 });
    expect(planSite([index, ...many.slice(1)])).not.toHaveProperty('status');
  });

  test('refuses a zip with no page, and one with a path that climbs', async () => {
    expect(await plan([{ name: 'a.css', data: 'a{}' }])).toMatchObject({ status: 422 });
    expect(
      await plan([
        { name: 'index.html', data: PAGE },
        { name: '../../evil.html', data: PAGE },
      ]),
    ).toMatchObject({
      status: 415,
    });
  });
});

describe('storeSite', () => {
  test('a lying entry takes the whole upload back out of storage', async () => {
    const { result, objects } = await upload([
      { name: 'index.html', data: PAGE },
      { name: 'a.css', data: 'a{}' },
      { name: 'bomb.png', data: new Uint8Array(8 * 1024 * 1024), declaredSize: 512 },
    ]);
    expect(result).toMatchObject({ status: 415 });
    expect(objects.size).toBe(0);
  });

  test('a liar in the last batch is caught before any write, row included', async () => {
    const { bucket } = memoryBucket();
    let puts = 0;
    const put = bucket.put;
    bucket.put = (...args) => {
      puts++;
      return put(...args);
    };
    const sqlite = migratedSqlite();
    const budget = new FakeBudget();
    const env = fakeEnv({ FILE_BUCKET: bucket, DB: new SqliteD1(sqlite), UPLOAD_BUDGET: budget });
    const fine = Array.from({ length: 6 }, (_, i) => ({ name: `f${i}.css`, data: 'a{}' }));
    const zip = await buildZip([
      { name: 'index.html', data: PAGE },
      ...fine,
      { name: 'bomb.png', data: new Uint8Array(1024 * 1024), declaredSize: 512 },
    ]);
    expect(await storeSite({ env, zip })).toMatchObject({ status: 415 });
    expect(puts).toBe(0);
    expect(sqlite.query('SELECT COUNT(*) AS n FROM uploads').get()).toEqual({ n: 0 });
    expect(budget.held()).toEqual({ bytes: 0, puts: 0 });
  });

  test('an R2 failure mid-write refunds only the writes that never landed', async () => {
    const { bucket } = memoryBucket();
    let puts = 0;
    const put = bucket.put;
    bucket.put = (...args) => {
      puts++;
      if (puts > 2) return Promise.reject(new Error('R2 is down'));
      return put(...args);
    };
    const budget = new FakeBudget();
    const env = fakeEnv({ FILE_BUCKET: bucket, DB: fakeDb(), UPLOAD_BUDGET: budget });
    const files = Array.from({ length: 3 }, (_, i) => ({ name: `f${i}.css`, data: 'a{}' }));
    const zip = await buildZip([{ name: 'index.html', data: PAGE }, ...files]);
    await expect(storeSite({ env, zip })).rejects.toThrow('R2 is down');
    expect(budget.held().puts).toBe(2);
  });

  test('the entry page must read as HTML, before anything is written', async () => {
    const { result, objects } = await upload([{ name: 'index.html', data: new Uint8Array([0x89, 0x50, 0xff, 0xfe]) }]);
    expect(result).toMatchObject({ status: 415 });
    expect(objects.size).toBe(0);
  });

  test('an entry page off the root is named in the answer', async () => {
    const { result } = await upload([
      { name: 'home page.html', data: PAGE },
      { name: 'css/site.css', data: 'a{}' },
    ]);
    expect(result).toMatchObject({ url: expect.stringMatching(/^\/h\/[\w-]{21}\/home%20page\.html$/) });
  });
});

describe('GET /h/:id/* for an unpacked zip', () => {
  const served = async () => {
    const { result, env } = await upload([
      { name: 'site/index.html', data: PAGE },
      { name: 'site/about.html', data: '<p>About</p>' },
      { name: 'site/css/site.css', data: 'body{background:url(/img/a.png)}' },
      { name: 'site/img/a.png', data: new Uint8Array([0x89, 0x50, 0x4e, 0x47]) },
      { name: 'site/img/logo.svg', data: '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>' },
      { name: 'site/app.js', data: 'console.log(1)' },
    ]);
    if ('status' in result) throw new Error(result.message);
    const get = (path: string, headers: Record<string, string> = {}) =>
      hostedPageRoutes.request(`${result.url}${path}`, { headers }, env, new FakeExecutionContext());
    return { get, id: result.id };
  };

  test('the page resolves relative and root-relative URLs inside the zip', async () => {
    const { get, id } = await served();
    const res = await get('', { 'Sec-Fetch-Dest': 'iframe' });
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain(`<base href="/h/${id}/">`);
    expect(body).toContain(`href="/h/${id}/css/site.css"`);
    expect(body).toContain(`<a href="/h/${id}/about.html">`);
    expect(body).toContain('src="img/a.png"');
  });

  test('a second page keeps every guard the first has', async () => {
    const { get } = await served();
    const framed = await get('/about.html', { 'Sec-Fetch-Dest': 'iframe' });
    expect(framed.status).toBe(200);
    expect(framed.headers.get('content-security-policy')).toBe("frame-ancestors 'self'");
    expect(framed.headers.get('cache-control')).toBe('no-store');
    expect((await get('/about.html', { 'Sec-Fetch-Dest': 'document' })).status).toBe(403);
    expect((await get('/about.html', { 'Sec-Fetch-Dest': 'empty' })).status).toBe(403);
    expect((await get('/about', { 'Sec-Fetch-Dest': 'iframe' })).status).toBe(200);
  });

  test('an asset opened on its own is sandboxed, typed and unsniffable', async () => {
    const { get } = await served();
    for (const [path, type] of [
      ['/img/logo.svg', 'image/svg+xml; charset=utf-8'],
      ['/app.js', 'text/javascript; charset=utf-8'],
      ['/img/a.png', 'image/png'],
    ]) {
      const res = await get(path ?? '', { 'Sec-Fetch-Dest': 'document' });
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toBe(type ?? '');
      expect(res.headers.get('content-security-policy')).toBe('sandbox');
      expect(res.headers.get('x-content-type-options')).toBe('nosniff');
      expect(res.headers.get('cross-origin-resource-policy')).toBe('same-origin');
    }
  });

  test('a stylesheet has its root-relative url() moved under the zip', async () => {
    const { get, id } = await served();
    expect(await (await get('/css/site.css')).text()).toBe(`body{background:url(/h/${id}/img/a.png)}`);
  });

  test('no path walks out of the upload, and no other site or service worker is served', async () => {
    const { get } = await served();
    for (const path of ['/../x', '/%2e%2e/x', '/img/..%2f..%2fx', '/img%2fa.png', '/a%00.png', '/missing.png']) {
      expect({ path, status: (await get(path)).status }).toEqual({ path, status: 404 });
    }
    expect((await get('/app.js', { 'Sec-Fetch-Site': 'cross-site' })).status).toBe(403);
    expect((await get('/app.js', { 'Sec-Fetch-Dest': 'serviceworker' })).status).toBe(403);
    // Sent by browsers that predate Sec-Fetch-Dest's serviceworker value.
    expect((await get('/app.js', { 'Service-Worker': 'script' })).status).toBe(403);
  });
});
