import { describe, expect, test } from 'bun:test';
import { join } from 'node:path';
import { isStoredUpload } from '@marklayer/brand/links';
import { opsArraySchema } from '@marklayer/types/ops';
import { SAMPLES, type SampleKind, sampleOps, samplePath } from '../shared/samples';
import { ensureSample } from './samples';
import { FakeBucket, FakeObject, fakeEnv } from './test-env';
import { classifyUpload } from './uploads';

const KINDS: SampleKind[] = ['pdf', 'image', 'video', 'html'];
const url = 'http://localhost/f/x';

describe('the landing page samples', () => {
  for (const kind of KINDS) {
    test(`${kind}: the viewer takes its path, and the shipped file is the type it is stored as`, async () => {
      const { asset, contentType } = SAMPLES[kind];
      expect(isStoredUpload(samplePath(kind))).toBe(true);
      const bytes = await Bun.file(join(import.meta.dir, '../static', asset)).bytes();
      expect(classifyUpload({ bytes, kind })).toEqual({ contentType });
    });

    test(`${kind}: opens with comments the share API accepts`, () => {
      let n = 0;
      const ops = sampleOps({ kind, newId: () => `op-${n++}`, now: 1 });
      expect(opsArraySchema.safeParse(ops).error).toBeUndefined();
      const nums = ops.flatMap((op) => (op.tool === 'comment' ? [op.num] : []));
      expect(nums).toEqual(nums.map((_, i) => i + 1));
      expect(nums.length).toBeGreaterThan(1);
    });
  }
});

describe('ensureSample', () => {
  const setup = () => {
    const stored = new Map<string, string | undefined>();
    const FILE_BUCKET = new FakeBucket({
      head: async (key) => (stored.has(key) ? new FakeObject({ data: new Uint8Array(1), contentType: '' }) : null),
      put: async (key, _body, options) => {
        const meta = options?.httpMetadata;
        stored.set(key, meta instanceof Headers ? undefined : meta?.contentType);
        return new FakeObject({ data: new Uint8Array(0), contentType: '' });
      },
    });
    const asked: string[] = [];
    const env = fakeEnv({ FILE_BUCKET });
    env.ASSETS.fetch = async (input) => {
      asked.push(new URL(input instanceof Request ? input.url : input).pathname);
      return new Response('bytes');
    };
    return { env, stored, asked };
  };

  test('stores a sample once, under its own type', async () => {
    const { env, stored, asked } = setup();
    const { id, asset, contentType } = SAMPLES.html;
    await ensureSample({ env, id, url });
    await ensureSample({ env, id, url });
    expect([...stored]).toEqual([[id, contentType]]);
    expect(asked).toEqual([asset]);
  });

  test('leaves every other upload id alone', async () => {
    const { env, stored, asked } = setup();
    await ensureSample({ env, id: 'abcdefghijklmnopqrstu', url });
    expect([stored.size, asked.length]).toEqual([0, 0]);
  });

  test('stores nothing when the asset is missing', async () => {
    const { env, stored } = setup();
    env.ASSETS.fetch = async () => new Response('', { status: 404 });
    await ensureSample({ env, id: SAMPLES.pdf.id, url });
    expect(stored.size).toBe(0);
  });
});
