import { describe, expect, test } from 'bun:test';
import { MAX_SITE_BYTES, MAX_SITE_FILE_BYTES } from '@marklayer/types/uploads';
import { fakeDb } from './test-d1';
import { FakeBucket, FakeBudget, FakeExecutionContext, FakeObject, fakeEnv } from './test-env';
import { buildZip } from './test-zip';
import { uploadRoutes } from './upload-routes';

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const PAGE = new TextEncoder().encode('<!doctype html><p>hi</p>');

function storage({ failPut = false }: { failPut?: boolean } = {}) {
  const keys: string[] = [];
  const bucket = new FakeBucket({
    put: async (key) => {
      if (failPut) throw new Error('R2 is down');
      keys.push(key);
      return new FakeObject({ data: new Uint8Array(0), contentType: '' });
    },
    delete: async (gone) => {
      for (const key of [gone].flat()) keys.splice(keys.indexOf(key), 1);
    },
  });
  return { bucket, keys };
}

const post = ({ kind, body, env }: { kind?: string; body: BodyInit; env: ReturnType<typeof fakeEnv> }) =>
  uploadRoutes.request(`/f${kind ? `?kind=${kind}` : ''}`, { method: 'POST', body }, env, new FakeExecutionContext());

class Limiter implements RateLimit {
  calls = 0;
  constructor(private readonly success: boolean) {}
  async limit(): Promise<RateLimitOutcome> {
    this.calls++;
    return { success: this.success };
  }
}

describe('POST /f rate limits', () => {
  test('a limited client is refused before a byte of its body is read', async () => {
    let pulled = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled++;
        controller.enqueue(PAGE);
      },
    });
    const env = fakeEnv({ SITE_UPLOAD_LIMITER: new Limiter(false) });
    const res = await uploadRoutes.request(
      // `duplex` is what lets a request carry a stream; the DOM types do not know it yet.
      new Request('http://x/f?kind=zip', { method: 'POST', body, ...{ duplex: 'half' } }),
      undefined,
      env,
      new FakeExecutionContext(),
    );
    expect(res.status).toBe(429);
    // One chunk is pulled when the stream is built, to fill its queue; reading it would pull more.
    expect(pulled).toBeLessThanOrEqual(1);
  });

  test('pages and zips answer to their own limiter, everything else to the general one', async () => {
    const site = new Limiter(true);
    const general = new Limiter(true);
    const env = fakeEnv({
      SITE_UPLOAD_LIMITER: site,
      UPLOAD_LIMITER: general,
      FILE_BUCKET: storage().bucket,
      DB: fakeDb(),
    });
    await post({ kind: 'html', body: PAGE, env });
    await post({ kind: 'zip', body: await buildZip([{ name: 'index.html', data: PAGE }]), env });
    expect([site.calls, general.calls]).toEqual([2, 0]);
    await post({ body: PNG, env });
    expect([site.calls, general.calls]).toEqual([2, 1]);
  });
});

describe('the daily upload budget on POST /f', () => {
  test('every kind of upload is counted, in bytes and in objects', async () => {
    const budget = new FakeBudget();
    const env = fakeEnv({ UPLOAD_BUDGET: budget, FILE_BUCKET: storage().bucket, DB: fakeDb() });
    expect((await post({ body: PNG, env })).status).toBe(200);
    expect((await post({ kind: 'html', body: PAGE, env })).status).toBe(200);
    const zip = await buildZip([
      { name: 'index.html', data: PAGE },
      { name: 'a.css', data: 'a{}' },
    ]);
    expect((await post({ kind: 'zip', body: zip, env })).status).toBe(200);
    expect(budget.reserved).toEqual([
      { bytes: PNG.byteLength, puts: 1 },
      { bytes: PAGE.byteLength, puts: 1 },
      { bytes: PAGE.byteLength + 3, puts: 2 },
    ]);
  });

  test('a spent day refuses with a 503 and writes nothing', async () => {
    const { bucket, keys } = storage();
    const env = fakeEnv({ UPLOAD_BUDGET: new FakeBudget({ bytes: 10, puts: 1 }), FILE_BUCKET: bucket, DB: fakeDb() });
    for (const upload of [
      { body: PNG },
      { kind: 'html', body: PAGE },
      { kind: 'zip', body: await buildZip([{ name: 'index.html', data: PAGE }]) },
    ]) {
      expect((await post({ ...upload, env })).status).toBe(503);
    }
    expect(keys).toEqual([]);
  });

  test('a write that fails is counted back out', async () => {
    const budget = new FakeBudget();
    const env = fakeEnv({ UPLOAD_BUDGET: budget, FILE_BUCKET: storage({ failPut: true }).bucket, DB: fakeDb() });
    expect((await post({ body: PNG, env })).status).toBe(500);
    expect((await post({ kind: 'zip', body: await buildZip([{ name: 'index.html', data: PAGE }]), env })).status).toBe(
      500,
    );
    expect(budget.reserved).toHaveLength(2);
    expect(budget.held()).toEqual({ bytes: 0, puts: 0 });
  });

  test('a zip refused after reserving gives the reservation back', async () => {
    const budget = new FakeBudget();
    const { bucket, keys } = storage();
    const env = fakeEnv({ UPLOAD_BUDGET: budget, FILE_BUCKET: bucket, DB: fakeDb() });
    const lying = await buildZip([
      { name: 'index.html', data: PAGE },
      { name: 'big.png', data: new Uint8Array(4 * 1024 * 1024), declaredSize: 100 },
    ]);
    expect((await post({ kind: 'zip', body: lying, env })).status).toBe(415);
    expect(budget.held()).toEqual({ bytes: 0, puts: 0 });
    expect(keys).toEqual([]);
  });
});

describe('zip caps against headers that lie', () => {
  const upload = async (zip: Uint8Array<ArrayBuffer>) => {
    const { bucket, keys } = storage();
    const env = fakeEnv({ FILE_BUCKET: bucket, DB: fakeDb() });
    return { res: await post({ kind: 'zip', body: zip, env }), keys };
  };

  test('per file: an entry past the cap that declares a small size is not stored', async () => {
    const zip = await buildZip([
      { name: 'index.html', data: PAGE },
      { name: 'big.png', data: new Uint8Array(MAX_SITE_FILE_BYTES + 1), declaredSize: 1000 },
    ]);
    const { res, keys } = await upload(zip);
    expect(res.status).toBe(415);
    expect(keys).toEqual([]);
  });

  test('total: entries that together unpack past the cap, each declaring little, store nothing', async () => {
    const each = MAX_SITE_FILE_BYTES - 1;
    const count = Math.ceil(MAX_SITE_BYTES / each) + 1;
    const zip = await buildZip([
      { name: 'index.html', data: PAGE },
      ...Array.from({ length: count }, (_, i) => ({ name: `v${i}.mp4`, data: new Uint8Array(each), declaredSize: 10 })),
    ]);
    const { res, keys } = await upload(zip);
    expect(res.status).toBe(415);
    expect(keys).toEqual([]);
  });

  test('count: files the directory does not own up to are never unpacked', async () => {
    const zip = await buildZip([
      { name: 'index.html', data: PAGE },
      { name: 'a.css', data: 'a{}' },
      { name: 'b.css', data: 'b{}' },
    ]);
    // The end record now claims one entry; the other two are still in the file.
    const end = new DataView(zip.buffer, zip.byteLength - 22);
    end.setUint16(8, 1, true);
    end.setUint16(10, 1, true);
    const { res, keys } = await upload(zip);
    expect(res.status).toBe(200);
    expect(keys).toHaveLength(1);
  });
});
