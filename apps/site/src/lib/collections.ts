import { getCollection } from 'astro:content';

/**
 * `getCollection` returns entries in filesystem (alphabetical) order. The hubs
 * and "related" grids are editorially ordered — the flagship comparison leads —
 * so every read goes through these helpers rather than getCollection directly.
 */
const byOrder = <T extends { data: { order: number } }>(entries: T[]): T[] =>
  [...entries].sort((a, b) => a.data.order - b.data.order);

export const getComparisons = async () => byOrder(await getCollection('compare'));
type Comparison = Awaited<ReturnType<typeof getComparisons>>[number];
export const getAlternatives = async () => byOrder(await getCollection('alternatives'));
type Alternative = Awaited<ReturnType<typeof getAlternatives>>[number];

/** The headings /vs/[slug] and /alternatives/[slug] set; the sidebar and search read the same function. */
export const compareH1 = ({ data }: Comparison): string =>
  data.h1 ?? `${data.competitor} vs MarkLayer: a free ${data.competitor} alternative`;
export const alternativesH1 = ({ data }: Alternative): string => data.h1 ?? `Free ${data.target} alternatives`;

export const getUseCases = async () => byOrder(await getCollection('useCases'));
export const getGuides = async () => byOrder(await getCollection('guides'));

/**
 * Releases, newest first. Sorted on the version rather than on `date`, because
 * two versions can share a day — and numerically, because a plain string compare
 * puts 0.10.0 before 0.9.0.
 */
export const getReleases = async () =>
  [...(await getCollection('releases'))].sort((a, b) =>
    b.data.version.localeCompare(a.data.version, undefined, { numeric: true }),
  );

/**
 * The published version number, from the newest release. Every surface that
 * states a version — the home page's `softwareVersion`, `llms.txt` — reads it
 * here, so none of them can drift from the changelog.
 */
export const getCurrentVersion = async (): Promise<string> => {
  const version = (await getReleases()).at(0)?.data.version;
  if (!version) throw new Error('collections: no releases to take the current version from');
  return version;
};

/**
 * Every competitor price, read out of the `Price` row of each comparison's own
 * table so no other surface restates a figure the comparison pages own. The
 * `Price` row label lives here and nowhere else.
 */
export const getCompetitorPrices = (comparisons: Comparison[]): { id: string; competitor: string; price: string }[] =>
  comparisons.flatMap((c) => {
    const price = c.data.rows.find((r) => r.feature === 'Price')?.them;
    return price ? [{ id: c.id, competitor: c.data.competitor, price }] : [];
  });

/**
 * The subset `/pricing` can quote: only entries carrying a concrete published
 * number — "paid plans per user" says nothing a reader can weigh — which is what
 * the currency test selects.
 */
export const getPublishedPrices = async () =>
  getCompetitorPrices(await getComparisons()).filter((p) => /[$€£]/.test(p.price));

export type SiteLink = { href: string; label: string };

/**
 * `compare` and `alternatives` share one slug per competitor, so a detail page
 * leads with a link across to its twin in the other collection when that twin
 * exists, then lists the rest of its own collection.
 */
export function relatedLinks<S extends { id: string }, O extends { id: string }>({
  entry,
  siblings,
  others = [],
  siblingLink,
  crossLink,
  extra = [],
}: {
  entry: S;
  siblings: S[];
  others?: O[];
  siblingLink: (sibling: S) => SiteLink;
  crossLink?: (twin: O) => SiteLink;
  /** Fixed links every page of the route carries, placed after the twin and ahead of the siblings. */
  extra?: SiteLink[];
}): SiteLink[] {
  const rest = siblings.filter((s) => s.id !== entry.id).map(siblingLink);
  const twin = others.find((o) => o.id === entry.id);
  return [...(twin && crossLink ? [crossLink(twin)] : []), ...extra, ...rest];
}
