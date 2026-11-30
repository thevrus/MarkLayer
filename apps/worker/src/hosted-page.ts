import { isUploadId, parseHostedPath } from '@marklayer/brand/links';
import { HTML_CONTENT_TYPE } from '@marklayer/types/uploads';
import type { Context } from 'hono';
import { Hono } from 'hono/tiny';
import { nanoid } from 'nanoid';
import type { Env } from './env';
import { injectedHead } from './proxy/inject';
import { hostedRouting, pageRewriter } from './proxy/rewrite';
import { isSiteType, siteKey } from './site-bundle';
import { uploadStore } from './store';
import { withReservation } from './upload-budget';
import { type ByteSpan, type RangedObject, rangedGet, spanHeaders, unsatisfiable } from './uploads';

type Storage = Pick<Env['Bindings'], 'DB' | 'FILE_BUCKET' | 'UPLOAD_BUDGET'>;

/** Writes one upload's row and bytes. Only ever inside `withReservation`, which counts them. */
export async function writeUpload({
  env,
  id,
  body,
  contentType,
}: {
  env: Pick<Storage, 'DB' | 'FILE_BUCKET'>;
  id: string;
  body: Uint8Array;
  contentType: string;
}): Promise<void> {
  // Row first: the cleanup cron sweeps R2 by what it finds in D1, so an object
  // written without one would never be collected.
  await uploadStore(env.DB).put({ id, size: body.byteLength });
  await env.FILE_BUCKET.put(id, body, { httpMetadata: { contentType } });
}

/** Store bytes whose type is already settled; the id is the access token. Null when the day's upload budget cannot cover them. */
export async function storeUpload({
  env,
  body,
  contentType,
}: {
  env: Storage;
  body: Uint8Array;
  contentType: string;
}): Promise<string | null> {
  const id = nanoid();
  return withReservation(
    { env, ask: { bytes: body.byteLength, puts: 1, site: contentType === HTML_CONTENT_TYPE } },
    async () => {
      await writeUpload({ env, id, body, contentType });
      return id;
    },
  );
}

/**
 * The R2 keys a hosted path may mean, in the order tried, each with the file path it stands for.
 * The root is a single uploaded page or a zip's `index.html`; a folder is its `index.html`; a
 * name with no extension may be a page written without one (`/about` for `about.html`).
 */
function candidates({ id, path }: { id: string; path: string }): { key: string; path: string; plain?: true }[] {
  const inSite = (file: string) => ({ key: siteKey({ id, path: file }), path: file });
  if (path === '') return [{ key: id, path: '', plain: true }, inSite('index.html')];
  if (path.endsWith('/')) return [inSite(`${path}index.html`)];
  const leaf = path.slice(path.lastIndexOf('/') + 1);
  return leaf.includes('.') ? [inSite(path)] : [inSite(path), inSite(`${path}.html`)];
}

interface HostedFile {
  object: R2ObjectBody;
  /** The file's own path in its upload, '' for a single uploaded page. */
  path: string;
  contentType: string;
  span?: ByteSpan;
}

type Opened = ({ kind: 'file' } & HostedFile) | Exclude<RangedObject, { kind: 'found' }>;

/** The stored file behind `/h/<id>/<path>`. Its type is read back against the allowlist rather than echoed, as `/f/` does. */
async function openHosted({
  env,
  id,
  path,
  range,
}: {
  env: Pick<Storage, 'FILE_BUCKET'>;
  id: string;
  path: string;
  range?: string;
}): Promise<Opened> {
  for (const candidate of candidates({ id, path })) {
    const found = await rangedGet({ bucket: env.FILE_BUCKET, key: candidate.key, header: range });
    if (found.kind === 'missing') continue;
    if (found.kind === 'unsatisfiable') return found;
    const { object, span } = found;
    const contentType = object.httpMetadata?.contentType;
    // A bare id is also where `/f/` keeps a PDF or an image: only a page is this route's to serve.
    if (!isSiteType(contentType) || (candidate.plain && contentType !== HTML_CONTENT_TYPE)) {
      void object.body.cancel();
      return { kind: 'missing' };
    }
    return { kind: 'file', object, path: candidate.path, contentType, span };
  }
  return { kind: 'missing' };
}

/** An uploaded page's source, or null when the path holds nothing, or something that is not a page. */
export async function readHostedPage({
  env,
  id,
  path = '',
}: {
  env: Pick<Storage, 'FILE_BUCKET'>;
  id: string;
  path?: string;
}): Promise<R2ObjectBody | null> {
  if (!isUploadId(id)) return null;
  const file = await openHosted({ env, id, path });
  return file.kind === 'file' && file.contentType === HTML_CONTENT_TYPE ? file.object : null;
}

const TEXT_TYPE = /^text\/|^application\/(json|xml|manifest\+json)$|^image\/svg\+xml$/;

/**
 * An uploaded page, through the proxy's rewriter and injected head so every tool works on it. It
 * runs on this origin unsandboxed like a proxied page, so it only ever renders inside the app's frame.
 */
function renderPage({ c, id, file }: { c: Context<Env>; id: string; file: HostedFile }): Response {
  c.executionCtx.waitUntil(uploadStore(c.env.DB).touch(id));

  const selfOrigin = new URL(c.req.url).origin;
  const routing = hostedRouting({ id, path: file.path, selfOrigin });
  const inject = injectedHead({
    resp: {
      status: 200,
      contentType: HTML_CONTENT_TYPE,
      finalUrl: c.req.url,
      stream: null,
      via: 'direct',
      challenged: false,
      firewall: null,
      egressIp: null,
      refreshTo: null,
    },
    routing,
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
  return pageRewriter({ inject, routing }).transform(new Response(file.object.body, { headers }));
}

/**
 * A zip's stylesheet, script, image or font. Opened on its own it is a stranger's file at this origin,
 * so `sandbox` gives it an opaque origin with script off, and `nosniff` holds it to its type.
 */
async function serveAsset({ c, id, file }: { c: Context<Env>; id: string; file: HostedFile }): Promise<Response> {
  const { object, contentType, span } = file;
  const headers = {
    'Content-Type': TEXT_TYPE.test(contentType) ? `${contentType}; charset=utf-8` : contentType,
    'Content-Security-Policy': 'sandbox',
    'X-Content-Type-Options': 'nosniff',
    // Only the framed page loads these; another site embedding them would make this a free CDN.
    'Cross-Origin-Resource-Policy': 'same-origin',
    'X-Robots-Tag': 'noindex',
    'Cache-Control': 'private, max-age=3600',
    'Accept-Ranges': 'bytes',
    ...(span && spanHeaders({ span, size: object.size })),
  };
  if (span) return new Response(object.body, { status: 206, headers });
  if (contentType !== 'text/css') return new Response(object.body, { headers });
  // `url(/img/a.png)` in a stylesheet means the zip's root, as it does in the page.
  const routing = hostedRouting({ id, path: file.path, selfOrigin: new URL(c.req.url).origin });
  return new Response(routing.css(await object.text()), { headers });
}

const app = new Hono<Env>();

const refuse = (c: Context<Env>, object?: R2ObjectBody): Response => {
  void object?.body.cancel();
  return c.text('Open this page through its MarkLayer link', 403);
};

app.get('/h/*', async (c) => {
  const ref = parseHostedPath(new URL(c.req.url).pathname);
  if (!ref) return c.notFound();
  const dest = c.req.header('Sec-Fetch-Dest');
  // A worker registered from here would outlive the frame and answer for this path on later visits.
  // `Service-Worker: script` is how a browser without that `Sec-Fetch-Dest` value says the same.
  const worker = dest === 'serviceworker' || c.req.header('Service-Worker') === 'script';
  if (worker || c.req.header('Sec-Fetch-Site') === 'cross-site') return refuse(c);

  const file = await openHosted({ env: c.env, ...ref, range: c.req.header('Range') });
  if (file.kind === 'missing') return c.notFound();
  if (file.kind === 'unsatisfiable') return unsatisfiable(file.size);
  if (file.contentType !== HTML_CONTENT_TYPE) return serveAsset({ c, id: ref.id, file });

  // Absent on old browsers (Safari < 16.4), which can open it top-level: no worse than /proxy.
  // A page is never served in part either: the rewriter needs all of it.
  if ((dest && dest !== 'iframe') || file.span) return refuse(c, file.object);
  return renderPage({ c, id: ref.id, file });
});

export { app as hostedPageRoutes };
