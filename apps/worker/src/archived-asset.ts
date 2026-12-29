import { archivedAsset } from '../shared/build-assets';
import type { Env } from './env';

/** A hashed file this version did not ship, from the archive every deploy adds to. Null when it was never deployed. */
export async function fromArchive({
  env,
  pathname,
}: {
  env: Pick<Env['Bindings'], 'OG_BUCKET'>;
  pathname: string;
}): Promise<Response | null> {
  const asset = archivedAsset(pathname);
  if (!asset) return null;
  // Storage being down must leave the plain 404, not turn it into a 500.
  const object = await env.OG_BUCKET.get(asset.key).catch(() => null);
  if (!object) return null;
  return new Response(object.body, {
    headers: {
      'Content-Type': asset.type,
      'Cache-Control': 'public, max-age=31536000, immutable',
      // The widget's files are imported by other people's sites.
      'Access-Control-Allow-Origin': '*',
    },
  });
}
