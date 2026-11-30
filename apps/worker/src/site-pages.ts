import routes from '@site/data/routes.json';
import type { Context, Next } from 'hono';
import { Hono } from 'hono/tiny';
import type { Env } from './env';

const app = new Hono<Env>();

// These pages are static assets, routed through the Worker only so `Accept` can pick
// HTML or the Markdown twin apps/site emits beside each one (scripts/emit-markdown.mjs).
// Running first means the asset layer's _headers no longer apply, so Cache-Control is set here.
const HOUR = 'public, max-age=3600';

/** Browsers never ask for text/markdown, so its presence alone marks an agent. */
export const acceptsMarkdown = (accept: string | undefined): boolean => (accept ?? '').includes('text/markdown');

/** Rough token estimate (~4 chars/token) for the x-markdown-tokens hint agents budget context with. */
export const markdownTokens = (body: string): string => String(Math.ceil(body.length / 4));

async function sitePage(c: Context<Env>, next: Next) {
  if (acceptsMarkdown(c.req.header('Accept'))) {
    const url = new URL(c.req.url);
    const md = await c.env.ASSETS.fetch(new URL(`${url.pathname}.md`, url));
    if (md.ok) {
      const body = await md.text();
      return c.body(body, 200, {
        'Content-Type': 'text/markdown; charset=utf-8',
        'Cache-Control': HOUR,
        Vary: 'Accept',
        'x-markdown-tokens': markdownTokens(body),
      });
    }
  }
  const res = await c.env.ASSETS.fetch(c.req.raw);
  // A slug with no page used to miss the asset layer into the proxy catch-all; keep that.
  if (res.status === 404) return next();
  const out = new Response(res.body, res);
  out.headers.set('Cache-Control', HOUR);
  out.headers.set('Vary', 'Accept');
  return out;
}

for (const path of [...routes.pages, ...routes.trees.map((t) => `${t}/*`)]) {
  app.get(path, sitePage);
}

export { app as sitePages };
