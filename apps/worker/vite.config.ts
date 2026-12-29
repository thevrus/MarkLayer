import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cloudflare } from '@cloudflare/vite-plugin';
import posthog from '@posthog/rollup-plugin';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, loadEnv } from 'vite';
// Relative so Vite inlines them: a bare workspace import stays external, and Node would have to load the .ts.
import { SITE_DEV_PORT, WORKER_DEV_PORT } from '../../packages/brand/src/index.ts';
import routes from '../site/src/data/routes.json';

/** `astro dev` in apps/site. */
const SITE_DEV_SERVER = { target: `http://localhost:${SITE_DEV_PORT}`, changeOrigin: true };

const alternation = (paths: string[]) => paths.map((path) => path.slice(1).replace('.', '\\.')).join('|');
const sitePaths = alternation([...routes.pages, ...Object.keys(routes.documents), ...routes.uncached]);
const siteTrees = alternation(routes.trees);

/**
 * Uploads the browser bundle's source maps to PostHog error tracking, then deletes them so
 * `public/` never serves them. Off without POSTHOG_API_KEY (`.env.local`), so dev and keyless builds are unchanged.
 */
function posthogSourceMaps(mode: string) {
  const env = loadEnv(mode, __dirname, 'POSTHOG_');
  if (!env.POSTHOG_API_KEY) return false;
  return {
    ...posthog({
      personalApiKey: env.POSTHOG_API_KEY,
      projectId: env.POSTHOG_PROJECT_ID,
      sourcemaps: { releaseName: 'marklayer-web' },
    }),
    // Its `config` hook turns maps on for every environment; only the browser bundle needs them.
    config: undefined,
    applyToEnvironment: (environment) => environment.name === 'client',
  };
}

/** Ahead of every asset tag, or a stylesheet could fail before anything is listening. */
const entryRetry = {
  name: 'marklayer-entry-retry',
  apply: 'build' as const,
  transformIndexHtml: {
    order: 'post' as const,
    handler: (html: string) => {
      const script = readFileSync(resolve(__dirname, 'web/entry-retry.js'), 'utf8').replace(/^\s*\/\/.*\n/gm, '');
      const charset = /<meta charset="UTF-8"\s*\/?>/i;
      if (!charset.test(html)) throw new Error('entry-retry: the shell has no charset meta to follow');
      return html.replace(charset, (meta) => `${meta}<script>${script}</script>`);
    },
  },
};

export default defineConfig(({ mode }) => {
  const sourceMaps = posthogSourceMaps(mode);
  return {
    plugins: [cloudflare(), tailwindcss(), entryRetry, sourceMaps],
    resolve: {
      alias: {
        '@ext': resolve(__dirname, '../extension'),
        '@site': resolve(__dirname, '../site/src'),
        react: 'preact/compat',
        'react-dom': 'preact/compat',
      },
    },
    esbuild: {
      jsxFactory: 'h',
      jsxFragment: 'Fragment',
      jsxImportSource: 'preact',
      jsx: 'automatic',
    },
    publicDir: 'static',
    build: {
      outDir: 'public',
      emptyOutDir: true,
    },
    // Scoped to the `client` environment only: @cloudflare/vite-plugin builds
    // separate Worker environments (one per `wrangler.jsonc` entry) that share
    // the top-level `build` config, and those don't know what to do with an
    // HTML entry — a shared `build.rollupOptions.input` here breaks the Worker
    // build with "Entry module ... cannot be external".
    environments: {
      client: {
        build: {
          sourcemap: sourceMaps ? 'hidden' : false,
          rollupOptions: {
            input: {
              main: resolve(__dirname, 'index.html'),
              doc: resolve(__dirname, 'doc.html'),
              app: resolve(__dirname, 'app.html'),
            },
          },
        },
      },
    },
    server: {
      // apps/site's shell hardcodes this origin (`WORKER_DEV` in src/lib/site.ts)
      // to borrow the stylesheet and SPA entry in dev. Vite's default is to bump
      // to the next free port when 5173 is taken, which leaves `/` on :4321
      // pointing at whatever still holds 5173 — usually a stale server from an
      // earlier session, answering with 500s. Fail loudly on the collision instead.
      port: WORKER_DEV_PORT,
      strictPort: true,
      // In production these paths are prerendered files inside this Worker's asset
      // bundle (see scripts/embed-site.mjs), so the Worker never sees them. There
      // is no bundle in dev, so without this they fall through Hono to the
      // `proxy.all('*')` catch-all and 404. Forward them to `astro dev` instead,
      // which `turbo run dev` starts alongside this server.
      proxy: {
        [`^/(${sitePaths})$`]: SITE_DEV_SERVER,
        [`^/(${siteTrees})(/.*)?$`]: SITE_DEV_SERVER,
        // The webfonts live in apps/site/public too; without this :5173 renders every face as its Arial fallback.
        '^/fonts/': SITE_DEV_SERVER,
      },
    },
  };
});
