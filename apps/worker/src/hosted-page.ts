import { hostedPagePath, isUploadId } from '@marklayer/brand/links';
import { HTML_CONTENT_TYPE } from '@marklayer/types/uploads';
import { Hono } from 'hono/tiny';
import { nanoid } from 'nanoid';
import type { Env } from './env';
import { injectedHead } from './proxy/inject';
import { pageRewriter } from './proxy/rewrite';
import { uploadStore } from './store';

type Storage = Pick<Env['Bindings'], 'DB' | 'FILE_BUCKET'>;

/** Store bytes whose type is already settled; the id is the access token. */
export async function storeUpload({
  env,
  body,
  contentType,
  id = nanoid(),
}: {
  env: Storage;
  body: Uint8Array;
  contentType: string;
  /** Minted by a caller that needs the path before the bytes are worth storing. */
  id?: string;
}): Promise<string> {
  // Row first: the cleanup cron sweeps R2 by what it finds in D1, so an object
  // written without one would never be collected.
  await uploadStore(env.DB).put({ id, size: body.byteLength });
  await env.FILE_BUCKET.put(id, body, { httpMetadata: { contentType } });
  return id;
}

/** An uploaded page's source, or null when the id holds nothing, or something that is not a page. */
export async function readHostedPage({ env, id }: { env: Pick<Storage, 'FILE_BUCKET'>; id: string }) {
  if (!isUploadId(id)) return null;
  const object = await env.FILE_BUCKET.get(id);
  if (!object || object.httpMetadata?.contentType !== HTML_CONTENT_TYPE) return null;
  return object;
}

const app = new Hono<Env>();

/**
 * An uploaded page, through the same rewriter and injected head as a proxied one, so every
 * tool works on it. It runs on this origin unsandboxed exactly as a proxied page does; what
 * an upload adds is persistence, so it only ever renders inside the app's own frame and never
 * as a page someone could be sent to.
 */
app.get('/h/:id', async (c) => {
  // Absent on old browsers (Safari < 16.4), which can open it top-level: no worse than /proxy.
  const dest = c.req.header('Sec-Fetch-Dest');
  if (dest && dest !== 'iframe') return c.text('Open this page through its MarkLayer link', 403);

  const id = c.req.param('id');
  const object = await readHostedPage({ env: c.env, id });
  if (!object) return c.notFound();
  c.executionCtx.waitUntil(uploadStore(c.env.DB).touch(id));

  const selfOrigin = new URL(c.req.url).origin;
  const baseUrl = new URL(hostedPagePath(id), selfOrigin);
  const inject = injectedHead({
    resp: {
      status: 200,
      contentType: HTML_CONTENT_TYPE,
      finalUrl: baseUrl.href,
      stream: null,
      via: 'direct',
      challenged: false,
      firewall: null,
      egressIp: null,
      refreshTo: null,
    },
    baseUrl,
    selfOrigin,
    env: c.env,
  });
  const headers = new Headers({
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Security-Policy': "frame-ancestors 'self'",
    'X-Robots-Tag': 'noindex',
    // A cached copy would answer a top-level visit without the frame check above running.
    'Cache-Control': 'no-store',
  });
  return pageRewriter({ baseUrl, selfOrigin, inject }).transform(new Response(object.body, { headers }));
});

export { app as hostedPageRoutes };
