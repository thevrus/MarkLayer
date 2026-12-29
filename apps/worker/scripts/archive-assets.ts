/**
 * Copies this build's hashed scripts and stylesheets into R2 before `wrangler deploy`.
 *
 * While a deploy rolls out, a visitor can get the page from one version and its scripts from the
 * other. The Worker answers a miss from here (src/archived-asset.ts), so both versions can serve both builds.
 */
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { archivedAsset } from '../shared/build-assets';

const BUCKET = 'marklayer-og';
const root = join(import.meta.dir, '..');
const client = join(root, 'public/client');

const entries = (await readdir(client, { recursive: true })).flatMap((file) => {
  const asset = archivedAsset(`/${file}`);
  return asset ? [{ key: asset.key, file: join(client, file) }] : [];
});

// The entry is what a mixed rollout breaks first; if its name stops matching, the archive is useless.
const shell = await Bun.file(join(client, 'index.html')).text();
const entry = /<script type="module"[^>]* src="([^"]+)"/.exec(shell)?.[1];
const entryKey = entry && archivedAsset(entry)?.key;
if (!entryKey || !entries.some(({ key }) => key === entryKey)) {
  throw new Error(`archive:assets: the shell's entry script (${entry ?? 'none found'}) is not in the archive list`);
}

const dir = await mkdtemp(join(tmpdir(), 'marklayer-assets-'));
try {
  const list = join(dir, 'list.json');
  await Bun.write(list, JSON.stringify(entries));
  await Bun.$`bunx wrangler r2 bulk put ${BUCKET} --filename ${list} --remote`.cwd(root);
} finally {
  await rm(dir, { recursive: true, force: true });
}
console.log(`archive:assets: ${entries.length} files copied to ${BUCKET}`);
