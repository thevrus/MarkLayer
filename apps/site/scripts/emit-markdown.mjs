/**
 * Write a Markdown twin beside every built article page (`vs/x.html` → `vs/x.md`).
 *
 * The Worker answers `Accept: text/markdown` on these paths with the twin, which is
 * what Cloudflare's paid "Markdown for Agents" toggle would do at the edge. The
 * conversion is the "Copy page" button's own, so the two never disagree. A page with
 * a hand-written twin (pricing.md, mcp.md) keeps it.
 */
import { access, glob, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ORIGIN } from '@marklayer/brand';
import { parseHTML } from 'linkedom';
import { pageMarkdown } from '../src/lib/page-markdown.ts';

const SITE = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(SITE, 'dist');
const routes = JSON.parse(await readFile(join(SITE, 'src/data/routes.json'), 'utf8'));

const exists = (p) =>
  access(p).then(
    () => true,
    () => false,
  );

const pages = [
  ...routes.pages.map((p) => `${p.slice(1)}.html`),
  ...(await Promise.all(routes.trees.map((t) => Array.fromAsync(glob(`${t.slice(1)}/*.html`, { cwd: DIST }))))).flat(),
];

let written = 0;
for (const file of pages) {
  const twin = join(DIST, file.replace(/\.html$/, '.md'));
  if (await exists(twin)) continue;
  const { document } = parseHTML(await readFile(join(DIST, file), 'utf8'));
  const root = document.querySelector('[data-ml-article]');
  if (!root) continue;
  await writeFile(twin, pageMarkdown({ root, url: `${ORIGIN}/${file.replace(/\.html$/, '')}` }));
  written++;
}
console.log(`emit-markdown — ${written} Markdown twins written`);
