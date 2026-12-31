import { MAX_CLIP_BYTES } from '@marklayer/types/uploads';
import { nanoid } from 'nanoid';
import type { Env } from './env';
import { uploadStore } from './store';
import { BUDGET_SPENT, withReservation } from './upload-budget';
import { type Refusal, sniffVideo } from './uploads';

/** Enough of the file to read its container's magic number. */
const SNIFF_BYTES = 12;

/** The first bytes of a stream, and the reader left just past them. */
async function openStream(stream: ReadableStream<Uint8Array>) {
  const reader = stream.getReader();
  let head = new Uint8Array(0);
  while (head.byteLength < SNIFF_BYTES) {
    const { done, value } = await reader.read();
    if (done) break;
    const joined = new Uint8Array(head.byteLength + value.byteLength);
    joined.set(head);
    joined.set(value, head.byteLength);
    head = joined;
  }
  return { head, reader };
}

/**
 * Stores a video as it arrives, holding a chunk at a time. R2 takes a stream only when it knows the
 * length, so the declared one is both the cap's evidence and enforced: `FixedLengthStream` fails the
 * write when the body turns out longer or shorter.
 */
export async function storeClip({
  env,
  stream,
  length,
}: {
  env: Pick<Env['Bindings'], 'DB' | 'FILE_BUCKET' | 'UPLOAD_BUDGET'>;
  stream: ReadableStream<Uint8Array>;
  length: number;
}): Promise<{ id: string } | Refusal> {
  if (!Number.isInteger(length) || length <= 0) return { status: 411, message: 'Content-Length required' };
  if (length > MAX_CLIP_BYTES) return { status: 413, message: 'Video too large' };

  const { head, reader } = await openStream(stream);
  const contentType = sniffVideo(head);
  if (!contentType) {
    await reader.cancel();
    return { status: 415, message: 'Not an MP4, MOV or WebM video' };
  }

  const id = nanoid();
  const stored = await withReservation({ env, ask: { bytes: length, puts: 1, site: false, clip: true } }, async () => {
    // Row first, as in `writeUpload`: the cleanup cron finds objects by their rows.
    await uploadStore(env.DB).put({ id, size: length });
    const { readable, writable } = new FixedLengthStream(length);
    const pump = async () => {
      const writer = writable.getWriter();
      try {
        await writer.write(head);
        for (let next = await reader.read(); !next.done; next = await reader.read()) await writer.write(next.value);
        await writer.close();
      } catch (err) {
        await writer.abort(err).catch(() => undefined);
        await reader.cancel(err).catch(() => undefined);
        throw err;
      }
    };
    await Promise.all([env.FILE_BUCKET.put(id, readable, { httpMetadata: { contentType } }), pump()]);
    return true;
  });
  if (stored) return { id };
  await reader.cancel();
  return BUDGET_SPENT;
}
