/** Where `scripts/archive-assets.ts` keeps every build's hashed files in OG_BUCKET. */
const ARCHIVE_PREFIX = 'build';

const TYPES: Record<string, string> = { js: 'text/javascript', mjs: 'text/javascript', css: 'text/css' };

/** Vite, Astro and the widget each end a name in an 8-character content hash: `main-yOgnaJPo.js`. */
const HASHED = /^\/(?:assets|_astro|widget)\/[\w.-]+[.-][\w-]{8}\.(js|mjs|css)$/;

/** The archive entry for a hashed script or stylesheet; null for any other path. */
export function archivedAsset(pathname: string): { key: string; type: string } | null {
  const ext = HASHED.exec(pathname)?.[1];
  return ext ? { key: `${ARCHIVE_PREFIX}${pathname}`, type: TYPES[ext] } : null;
}
