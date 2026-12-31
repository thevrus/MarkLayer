import { ANALYTICS_KEY_META } from '../shared/analytics-key';
import type { Env } from './env';

/**
 * The shell names this build's hashed chunks, so a cached shell keeps running an old build
 * (its files survive only in the archive, src/archived-asset.ts). Vite suggests `no-cache`, but history navigation may show
 * a cached copy unrevalidated, and restored tabs kept opening pre-deploy builds; `no-store` leaves none.
 */
export const SHELL_CACHE = 'no-store';

/** A PostHog project key, which is public. Anything else in POSTHOG_KEY (a `phx_` personal key) must never reach a page. */
const PROJECT_KEY = /^phc_[A-Za-z0-9_-]+$/;

/** A page shell from the asset layer. The one way to serve one, so no route inherits the asset's caching. */
export async function shellResponse({
  env,
  url,
  path = '/',
}: {
  env: Pick<Env['Bindings'], 'ASSETS' | 'POSTHOG_KEY'>;
  url: string | URL;
  path?: string;
}): Promise<Response> {
  const asset = await env.ASSETS.fetch(new Request(new URL(path, url)));
  const key = env.POSTHOG_KEY;
  const shell =
    asset.ok && key && PROJECT_KEY.test(key)
      ? withAnalyticsKey({ asset, html: await asset.text(), key })
      : new Response(asset.body, asset);
  shell.headers.set('Cache-Control', SHELL_CACHE);
  return shell;
}

/** Added per request, not at build time: a build missing its env file shipped with analytics silently off. */
function withAnalyticsKey({ asset, html, key }: { asset: Response; html: string; key: string }): Response {
  const headers = new Headers(asset.headers);
  // Both describe the asset as stored, not the edited page.
  headers.delete('Content-Length');
  headers.delete('ETag');
  const tagged = html.replace('</head>', `<meta name="${ANALYTICS_KEY_META}" content="${key}"></head>`);
  return new Response(tagged, { status: asset.status, headers });
}
