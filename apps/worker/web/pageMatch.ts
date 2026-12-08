import { type CommentOp, type DrawOp, isClosed, isSiteWide, resolveOpStatus } from '@marklayer/types/ops';

/** Query params that only say where a visitor came from; the same page under any of them is one page. */
const TRACKING_PARAMS = new Set([
  'gclid',
  'dclid',
  'gbraid',
  'wbraid',
  'fbclid',
  'msclkid',
  'yclid',
  '_gl',
  'mc_eid',
  'mc_cid',
]);

/**
 * Canonical form for comparing two page URLs: fragment and tracking params dropped.
 * Trailing slash, path case and every other param are kept; they can serve different pages.
 */
export function normalizePageUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return raw;
  }
  url.hash = '';
  for (const key of [...url.searchParams.keys()]) {
    if (key.startsWith('utm_') || TRACKING_PARAMS.has(key)) url.searchParams.delete(key);
  }
  return url.href;
}

/** Index of the page already showing `url`, or -1. */
export function findPageIndex({ pages, url }: { pages: { url: string | null }[]; url: string }): number {
  const wanted = normalizePageUrl(url);
  return pages.findIndex((p) => p.url !== null && normalizePageUrl(p.url) === wanted);
}

const siteOf = (raw: string | null): string | null => {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.origin : null;
  } catch {
    // A stored upload is a bare path: it has no origin, and two uploads are not one site.
    return null;
  }
};

/**
 * What "site" means for a site-wide comment: two pages of one origin. A room is a single URL,
 * so only a project knows that two pages belong together, and the origin is what says they share a header.
 */
export function sameSite({ a, b }: { a: string | null; b: string | null }): boolean {
  const site = siteOf(a);
  return site !== null && site === siteOf(b);
}

/** A site-wide comment showing on a page other than the one it was left on. */
export interface SiteComment {
  op: CommentOp;
  /** The project page whose room owns the thread. */
  pageIdx: number;
  replies: number;
}

const BARE_PAGE = new Set(['body', 'html']);

/**
 * The open site-wide comments the rest of the project left for page `current`. Each still lives in
 * its own page's room, so lists count it once; a closed one stays on the page that owns it.
 */
export function siteCommentsFor({
  pages,
  current,
}: {
  pages: readonly { url: string | null; ops: readonly DrawOp[] }[];
  current: number;
}): SiteComment[] {
  const here = pages[current];
  if (!here) return [];
  return pages.flatMap((page, pageIdx) => {
    if (pageIdx === current || !sameSite({ a: page.url, b: here.url })) return [];
    return page.ops.flatMap((op) => {
      // A pin dropped on bare page binds to <body>, which every page has: that is no shared element.
      if (!isSiteWide(op) || !op.target || BARE_PAGE.has(op.target.selector) || isClosed(resolveOpStatus(op)))
        return [];
      const replies = page.ops.filter((o) => o.tool === 'comment' && o.parentId === op.id).length;
      return [{ op, pageIdx, replies }];
    });
  });
}
