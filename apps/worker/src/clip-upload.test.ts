import { describe, expect, test } from 'bun:test';
import { MAX_CLIP_BYTES } from '@marklayer/types/uploads';
import { storeClip } from './clip-upload';
import { fakeDb } from './test-d1';
import { FakeBucket, FakeBudget, FakeObject, fakeEnv } from './test-env';

/** workerd's own: a pass-through that fails when what went in is not the length promised. */
class FixedLength extends TransformStream<Uint8Array, Uint8Array> {
  constructor(length: number) {
    let seen = 0;
    super({
      transform(chunk, controller) {
        seen += chunk.byteLength;
        if (seen > length) throw new TypeError('too long');
        controller.enqueue(chunk);
      },
      flush() {
        if (seen !== length) throw new TypeError('too short');
      },
    });
  }
}
Object.assign(globalThis, { FixedLengthStream: FixedLength });

const MP4 = new Uint8Array([0, 0, 0, 24, ...Array.from('ftypisom', (c) => c.charCodeAt(0)), 1, 2, 3, 4, 5]);

const inChunks = ({ bytes, size }: { bytes: Uint8Array; size: number }) =>
  new ReadableStream<Uint8Array>({
    start(controller) {
      for (let at = 0; at < bytes.byteLength; at += size) controller.enqueue(bytes.slice(at, at + size));
      controller.close();
    },
  });

function setup() {
  const stored: { bytes: Uint8Array; type: unknown }[] = [];
  const budget = new FakeBudget();
  const bucket = new FakeBucket({
    put: async (_key: string, value: unknown, options?: R2PutOptions) => {
      if (!(value instanceof ReadableStream)) throw new Error('expected a stream');
      const bytes = new Uint8Array(await new Response(value).arrayBuffer());
      const meta = options?.httpMetadata;
      stored.push({ bytes, type: meta && 'contentType' in meta ? meta.contentType : undefined });
      return new FakeObject({ data: new Uint8Array(0), contentType: '' });
    },
  });
  return { stored, budget, env: fakeEnv({ FILE_BUCKET: bucket, UPLOAD_BUDGET: budget, DB: fakeDb() }) };
}

describe('storeClip', () => {
  test('stores every byte, including those read to recognise the file', async () => {
    const { env, stored, budget } = setup();
    const result = await storeClip({ env, stream: inChunks({ bytes: MP4, size: 5 }), length: MP4.byteLength });
    expect(result).toHaveProperty('id');
    expect(stored).toEqual([{ bytes: MP4, type: 'video/mp4' }]);
    expect(budget.held().bytes).toBe(MP4.byteLength);
  });

  test.each([
    ['no declared length', MP4, Number.NaN, 411],
    ['over the cap', MP4, MAX_CLIP_BYTES + 1, 413],
    ['not a video', new TextEncoder().encode('<!doctype html><p>hi</p>'), 24, 415],
  ])('refuses %s before reserving or storing anything', async (_why, bytes, length, status) => {
    const { env, stored, budget } = setup();
    expect(await storeClip({ env, stream: inChunks({ bytes, size: 64 }), length })).toMatchObject({ status });
    expect(stored).toEqual([]);
    expect(budget.reserved).toEqual([]);
  });

  test.each([
    ['longer', MP4.byteLength - 1],
    ['shorter', MP4.byteLength + 1],
  ])('a body %s than it declared is not kept, and its budget is handed back', async (_why, length) => {
    const { env, stored, budget } = setup();
    await expect(storeClip({ env, stream: inChunks({ bytes: MP4, size: 4 }), length })).rejects.toThrow();
    expect(stored).toEqual([]);
    expect(budget.held()).toEqual({ bytes: 0, puts: 0 });
  });
});
