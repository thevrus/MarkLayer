/**
 * Append the per-route Cache-Control rules from src/data/routes.json to dist/_headers.
 *
 * public/_headers keeps the rules with no route behind them. Cloudflare comma-joins a
 * header set by two matching rules, so `/*` must never carry Cache-Control: that is also
 * what keeps the SPA shell at `/` from inheriting a one-hour max-age.
 */
import { access, appendFile, readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SITE = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const HOUR = 'public, max-age=3600';
const DAY = 'public, max-age=86400';

const routes = JSON.parse(await readFile(join(SITE, 'src/data/routes.json'), 'utf8'));

const rule = ({ path, cache, type }) =>
  `${path}\n  Cache-Control: ${cache}\n${type ? `  Content-Type: ${type}\n` : ''}`;

// Markdown twins of top-level pages (scripts/emit-markdown.mjs, which runs first);
// a tree's twins already sit under its `/x/*` rule.
const MARKDOWN = 'text/markdown; charset=utf-8';
const twins = [];
for (const page of routes.pages) {
  const path = `${page}.md`;
  if (path in routes.documents) continue;
  if (
    await access(join(SITE, `dist${path}`)).then(
      () => true,
      () => false,
    )
  )
    twins.push(path);
}

const rules = [
  ...routes.pages.map((path) => rule({ path, cache: HOUR })),
  ...twins.map((path) => rule({ path, cache: HOUR, type: MARKDOWN })),
  ...routes.trees.map((path) => rule({ path: `${path}/*`, cache: HOUR })),
  ...Object.entries(routes.documents).map(([path, type]) => rule({ path, cache: DAY, type })),
];

await appendFile(join(SITE, 'dist/_headers'), `\n${rules.join('\n')}`);
console.log(`emit-headers — ${rules.length} route rules appended to dist/_headers`);
