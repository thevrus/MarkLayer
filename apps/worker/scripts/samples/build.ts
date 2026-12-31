/**
 * Draws `static/samples/` from artwork.ts. macOS only (the fonts and the H.264 encoder are the
 * system's): `bun scripts/samples/build.ts`. A stored sample is never refreshed, so a changed
 * file needs a new id in shared/samples.ts.
 */
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { $ } from 'bun';
import { chromium } from 'playwright';
import { FILM, filmFrame, guide, page, poster } from './artwork';

const out = join(import.meta.dir, '../../static/samples');
const browser = await chromium.launch();
const tab = await browser.newPage({ viewport: { width: 1600, height: 1000 } });

await tab.setContent(poster);
await tab.screenshot({ path: join(out, 'poster.png') });
await tab.setContent(guide);
await tab.pdf({ path: join(out, 'guide.pdf'), preferCSSPageSize: true, printBackground: true });
// Not .html: the asset layer would serve that as a page of the site, and redirect the name.
await Bun.write(join(out, 'page.txt'), page);

const frames = await mkdtemp(join(tmpdir(), 'sample-film-'));
const TABS = 4;
const film = async (first: number) => {
  const reel = await browser.newPage({ viewport: { width: FILM.width, height: FILM.height } });
  for (let i = first; i < FILM.fps * FILM.seconds; i += TABS) {
    await reel.setContent(filmFrame(i / FILM.fps));
    await reel.screenshot({ path: join(frames, `${String(i).padStart(4, '0')}.png`) });
  }
};
await Promise.all(Array.from({ length: TABS }, (_, i) => film(i)));
await browser.close();
await $`swift ${join(import.meta.dir, 'encode.swift')} ${frames} ${join(frames, 'film.mp4')} ${FILM.fps}`;
// Copied out, because the encoder can leave a scratch file beside its output.
await Bun.write(join(out, 'film.mp4'), Bun.file(join(frames, 'film.mp4')));
await rm(frames, { recursive: true });
