import { SAMPLES } from '../shared/samples';
import type { Env } from './env';

const byId = new Map(Object.values(SAMPLES).map((sample) => [sample.id, sample]));

/**
 * Copies a landing page sample into upload storage the first time it is asked for, so every reader
 * (ranges, the page rewriter, agents) finds an ordinary upload. It gets no `uploads` row, which is
 * what keeps the retention sweep off it.
 */
export async function ensureSample({
  env,
  id,
  url,
}: {
  env: Pick<Env['Bindings'], 'ASSETS' | 'FILE_BUCKET'>;
  id: string;
  /** The request's own, for its origin: the dev asset server refuses hosts it does not know. */
  url: string;
}): Promise<void> {
  const sample = byId.get(id);
  if (!sample || (await env.FILE_BUCKET.head(id))) return;
  const asset = await env.ASSETS.fetch(new Request(new URL(sample.asset, url)));
  if (!asset.ok) {
    console.error('sample asset missing', sample.asset, asset.status);
    return;
  }
  await env.FILE_BUCKET.put(id, await asset.arrayBuffer(), { httpMetadata: { contentType: sample.contentType } });
}
