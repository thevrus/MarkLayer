/**
 * An uploaded zip, turned into the files `/h/{id}/…` serves. Everything is decided from the central
 * directory before a byte is inflated, so a refusal costs nothing; `readZipEntry` holds each entry to it.
 */

import { hostedEntryPath, isSafeFilePath } from '@marklayer/brand/links';
import {
  HTML_CONTENT_TYPE,
  MAX_HTML_BYTES,
  MAX_SITE_BYTES,
  MAX_SITE_FILE_BYTES,
  MAX_SITE_FILES,
  UPLOAD_FORMATS,
} from '@marklayer/types/uploads';
import { nanoid } from 'nanoid';
import type { Env } from './env';
import { uploadStore } from './store';
import { BUDGET_SPENT, type Reservation, withReservation } from './upload-budget';
import { classifyHtml, type Refusal } from './uploads';
import { readZipDirectory, readZipEntry, ZIP_DEFLATED, ZIP_STORED, type ZipEntry } from './zip';

/** Allowlisted, since the type becomes a header at this origin; SVG is safe here under `sandbox`, unlike `/f/`. */
const SITE_TYPES: Record<string, string> = {
  // What `/f/` takes too. WebM's video row comes after its audio one, so `webm` is served as video.
  ...Object.fromEntries(UPLOAD_FORMATS.map((format) => [format.extension, format.contentType])),
  html: HTML_CONTENT_TYPE,
  htm: HTML_CONTENT_TYPE,
  css: 'text/css',
  js: 'text/javascript',
  mjs: 'text/javascript',
  json: 'application/json',
  map: 'application/json',
  webmanifest: 'application/manifest+json',
  txt: 'text/plain',
  csv: 'text/csv',
  xml: 'application/xml',
  svg: 'image/svg+xml',
  jpeg: 'image/jpeg',
  ico: 'image/x-icon',
  bmp: 'image/bmp',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  otf: 'font/otf',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  wasm: 'application/wasm',
};

const SERVED_TYPES = new Set(Object.values(SITE_TYPES));

/** The stored type read back, as `isUploadType` does for `/f/`: it is about to be a header. */
export const isSiteType = (contentType: string | undefined): contentType is string =>
  contentType !== undefined && SERVED_TYPES.has(contentType);

/** The type a path is served as, or undefined for a kind of file a site upload does not carry. */
export function siteContentType(path: string): string | undefined {
  const dot = path.lastIndexOf('.');
  return dot > path.lastIndexOf('/') ? SITE_TYPES[path.slice(dot + 1).toLowerCase()] : undefined;
}

export const SITE_PREFIX = 'site/';
/** Where one file of an upload lives in R2; `path` '' is its folder. Plain upload ids hold no `/`, so the prefix is the bundles' alone. */
export const siteKey = ({ id, path }: { id: string; path: string }): string => `${SITE_PREFIX}${id}/${path}`;

export interface SiteFile {
  path: string;
  contentType: string;
  zip: ZipEntry;
}

/** A raw directory count far above what is kept: junk is skipped, but a directory this long is not a design. */
const MAX_ZIP_ENTRIES = 5000;

const OS_JUNK = new Set(['__MACOSX', 'Thumbs.db', 'desktop.ini']);
const isJunk = (segment: string): boolean => segment.startsWith('.') || OS_JUNK.has(segment);

/**
 * An entry's name as a path below the upload's root: `null` to leave the entry out, `'unsafe'`
 * to refuse the archive. A name that climbs or starts at a root is never a packaging accident.
 */
export function sitePath(name: string): string | null | 'unsafe' {
  const slashed = name.replaceAll('\\', '/');
  if (/\p{Cc}/u.test(slashed) || slashed.startsWith('/') || /^[A-Za-z]:/.test(slashed)) return 'unsafe';
  const segments = slashed.split('/');
  if (segments.includes('..')) return 'unsafe';
  // A folder's own entry, or a name whose bytes were not UTF-8.
  if (slashed.endsWith('/') || slashed.includes('�')) return null;
  const kept = segments.filter((segment) => segment !== '' && segment !== '.');
  if (kept.length === 0 || kept.some(isJunk)) return null;
  const path = kept.join('/').normalize('NFC');
  return isSafeFilePath(path) ? path : null;
}

const isPage = (file: { contentType: string }): boolean => file.contentType === HTML_CONTENT_TYPE;
const depth = (path: string): number => path.split('/').length;

/**
 * The page a zip opens on: `index.html` (or `.htm`) at the root, the only page at the root, the
 * shallowest `index.html`, the only page anywhere. Undefined when it holds none to choose.
 */
export function pickEntryPage(paths: string[]): string | undefined {
  const pages = paths.filter((path) => siteContentType(path) === HTML_CONTENT_TYPE);
  const rootIndex = ['index.html', 'index.htm'].find((name) => pages.includes(name));
  if (rootIndex) return rootIndex;
  const atRoot = pages.filter((path) => depth(path) === 1);
  if (atRoot.length === 1) return atRoot[0];
  const indexes = pages
    .filter((path) => /(^|\/)index\.html?$/i.test(path))
    .sort((a, b) => depth(a) - depth(b) || a.localeCompare(b));
  if (indexes[0]) return indexes[0];
  return pages.length === 1 ? pages[0] : undefined;
}

/** The one folder every path sits in, as `dir/`, or '' when there is none to strip. */
function commonRootFolder(paths: string[]): string {
  const [first = ''] = paths;
  const folder = first.includes('/') ? `${first.split('/', 1)[0]}/` : '';
  return folder && paths.every((path) => path.startsWith(folder)) ? folder : '';
}

interface SitePlan {
  files: SiteFile[];
  page: SiteFile;
  bytes: number;
}

/**
 * What will be stored from a zip's directory and which page opens, or why nothing will be. The root
 * is the zip's own, or the one folder that wraps everything once `__MACOSX` and dotfiles are set aside.
 */
export function planSite(entries: ZipEntry[]): SitePlan | Refusal {
  const named: { path: string; entry: ZipEntry }[] = [];
  for (const entry of entries) {
    const path = sitePath(entry.name);
    if (path === 'unsafe') return { status: 415, message: 'Zip holds an unsafe file path' };
    if (path !== null && !entry.symlink) named.push({ path, entry });
  }

  const wrapper = commonRootFolder(named.map(({ path }) => path));
  const files = new Map<string, SiteFile>();
  for (const { path: full, entry } of named) {
    const path = full.slice(wrapper.length);
    const contentType = siteContentType(path);
    // First spelling wins: two entries at one path is not something a packer produces.
    if (!contentType || files.has(path)) continue;
    if (entry.method !== ZIP_STORED && entry.method !== ZIP_DEFLATED) {
      return { status: 415, message: 'Zip uses a compression this cannot read' };
    }
    files.set(path, { path, contentType, zip: entry });
  }

  const pagePath = pickEntryPage([...files.keys()]);
  const page = pagePath === undefined ? undefined : files.get(pagePath);
  if (!page) return { status: 422, message: 'No HTML page to open in that zip' };
  if (files.size > MAX_SITE_FILES) return { status: 413, message: 'Too many files in zip' };
  let bytes = 0;
  for (const file of files.values()) {
    const cap = isPage(file) ? MAX_HTML_BYTES : MAX_SITE_FILE_BYTES;
    if (file.zip.size > cap) return { status: 413, message: 'A file in the zip is too large' };
    bytes += file.zip.size;
  }
  if (bytes > MAX_SITE_BYTES) return { status: 413, message: 'Zip unpacks to too much' };
  return { files: [...files.values()], page, bytes };
}

type Storage = Pick<Env['Bindings'], 'DB' | 'FILE_BUCKET' | 'UPLOAD_BUDGET'>;

/** Under the six connections an invocation may have open. */
const WRITE_CONCURRENCY = 5;

const DAMAGED: Refusal = { status: 415, message: 'Zip is damaged' };

/** Unpack a zip into R2 and answer with the path its entry page renders at, or why nothing was stored. */
export async function storeSite({
  env,
  zip,
}: {
  env: Storage;
  zip: Uint8Array<ArrayBuffer>;
}): Promise<{ id: string; url: string } | Refusal> {
  const directory = readZipDirectory({ bytes: zip, maxEntries: MAX_ZIP_ENTRIES });
  if ('status' in directory) return directory;
  const plan = planSite(directory.entries);
  if ('status' in plan) return plan;
  // Reserved on what the directory declares, which is the most `readZipEntry` lets any entry become.
  const ask = { bytes: plan.bytes, puts: plan.files.length, site: true };
  const stored = await withReservation({ env, ask }, async (reservation) => {
    const result = await unpack({ env, zip, plan, reservation });
    if ('status' in result) await reservation.release();
    return result;
  });
  return stored ?? BUDGET_SPENT;
}

async function unpack({
  env,
  zip,
  plan,
  reservation,
}: {
  env: Storage;
  zip: Uint8Array<ArrayBuffer>;
  plan: SitePlan;
  reservation: Reservation;
}): Promise<{ id: string; url: string } | Refusal> {
  // Every entry is inflated and checked, one at a time, before the first write: a liar anywhere
  // costs no R2 write and no row. MAX_SITE_BYTES bounds what is held here beside the zip.
  const kept: { file: SiteFile; body: Uint8Array }[] = [];
  for (const file of plan.files) {
    const body = await readZipEntry({ bytes: zip, entry: file.zip });
    if (!body) return DAMAGED;
    const readable = !isPage(file) || !('status' in classifyHtml(body));
    if (file === plan.page && !readable) return { status: 415, message: 'The page in that zip is not readable HTML' };
    // A page that is not text is left out rather than served as one.
    if (readable) kept.push({ file, body });
  }

  const id = nanoid();
  // Row first, as for any upload: the cron finds a bundle's files through it.
  await uploadStore(env.DB).put({ id, size: plan.bytes });
  const written: string[] = [];
  const landed = { bytes: 0, puts: 0 };
  let failure: { reason: unknown } | undefined;
  let next = 0;
  // A pool rather than fixed batches, so one slow file does not idle the other connections.
  const worker = async (): Promise<void> => {
    for (let item = kept[next++]; item && !failure; item = kept[next++]) {
      const { file, body } = item;
      const key = siteKey({ id, path: file.path });
      written.push(key);
      try {
        await env.FILE_BUCKET.put(key, body, { httpMetadata: { contentType: file.contentType } });
        landed.bytes += file.zip.size;
        landed.puts += 1;
      } catch (reason) {
        failure ??= { reason };
      }
    }
  };
  // Every worker is awaited, not raced: a write still in flight after the cleanup below would land an orphan.
  await Promise.all(Array.from({ length: WRITE_CONCURRENCY }, worker));
  if (failure) {
    // Each write that landed was a billed operation, so only the rest is handed back, before a delete that may throw.
    await reservation.release({ bytes: plan.bytes - landed.bytes, puts: plan.files.length - landed.puts });
    await env.FILE_BUCKET.delete(written);
    throw failure.reason;
  }
  return { id, url: hostedEntryPath({ id, path: plan.page.path }) };
}
