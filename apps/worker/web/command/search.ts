/** What the ranking reads from a row: its title, and everything else worth matching on. */
export interface Searchable {
  title: string;
  /** Secondary text: an annotation's body, a tool's other names, a page's URL. */
  keywords?: string;
}

const WHOLE_PREFIX = 100;

/**
 * How well `query` matches, or 0 for no match. A title that starts with the whole
 * query wins outright; otherwise every word must land somewhere, and a word that
 * starts a title word outranks one buried in it, which outranks one found only in
 * the keywords.
 */
export function scoreItem({ query, item }: { query: string; item: Searchable }): number {
  const q = query.trim().toLowerCase();
  if (!q) return 1;
  const title = item.title.toLowerCase();
  if (title.startsWith(q)) return WHOLE_PREFIX;
  const words = title.split(/[^\p{L}\p{N}]+/u);
  const rest = item.keywords?.toLowerCase() ?? '';
  let total = 0;
  for (const token of q.split(/\s+/)) {
    const score = words.some((w) => w.startsWith(token)) ? 3 : title.includes(token) ? 2 : rest.includes(token) ? 1 : 0;
    if (score === 0) return 0;
    total += score;
  }
  return total;
}

/** The matches, best first. Equal scores keep their given order, so an empty query is the list as built. */
export function rankItems<T extends Searchable>({ query, items }: { query: string; items: readonly T[] }): T[] {
  return items
    .map((item, i) => ({ item, i, score: scoreItem({ query, item }) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .map((r) => r.item);
}
