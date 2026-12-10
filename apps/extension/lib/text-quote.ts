import type { SelectionRect, TextQuote } from '@marklayer/types/ops';
import { type AnchorContext, type AnchorStrategy, type AnchorTarget, resolveAnchorPoint } from './anchor';
import { anchorGeneration } from './anchor-generation';
import { scrollOffset } from './scroller';

/** Characters of context kept on each side of a quote. */
export const QUOTE_CONTEXT = 32;

/** Past this much text the element is a page, not a passage: searching it every mutation costs too much. */
const MAX_ROOT_TEXT = 50_000;

const SKIPPED = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE']);
const SPACE = /\s/;

// Whitespace is dropped, not collapsed: `Selection.toString()` writes line breaks
// between blocks where the DOM's text nodes have none.
export const stripSpace = (s: string): string => s.replace(/\s+/g, '');

// nodeType, not instanceof: the frame's nodes belong to another realm.
const isText = (n: Node): n is Text => n.nodeType === 3;

function textNodes(root: Node): Text[] {
  const doc = root.ownerDocument;
  if (!doc) return [];
  const walker = doc.createTreeWalker(root, 4, {
    acceptNode: (n) => (n.parentElement && SKIPPED.has(n.parentElement.tagName) ? 2 : 1),
  });
  const out: Text[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) if (isText(n)) out.push(n);
  return out;
}

// UTF-16 units, as `slice` counts them: an emoji is two.
const countText = (s: string): number => {
  let n = 0;
  for (let i = 0; i < s.length; i++) if (!SPACE.test(s.charAt(i))) n++;
  return n;
};

/** How many non-space characters of `nodes` sit before a range boundary. */
function charsBefore({ nodes, container, offset }: { nodes: Text[]; container: Node; offset: number }): number {
  const doc = container.ownerDocument;
  if (!doc) return 0;
  const point = doc.createRange();
  point.setStart(container, offset);
  point.collapse(true);
  let count = 0;
  for (const node of nodes) {
    if (node === container) return count + countText(node.data.slice(0, offset));
    if (point.comparePoint(node, 0) >= 0) return count;
    count += countText(node.data);
  }
  return count;
}

/**
 * The text either side of a selection (`head` to `tail`) inside `root`, the element it is
 * anchored to: re-finding searches that element alone, so context from outside it would
 * score the true occurrence lower than a lookalike.
 */
export function quoteContext({ root, head, tail }: { root: Node; head: Range; tail: Range }): TextQuote {
  const nodes = textNodes(root);
  const text = stripSpace(nodes.map((n) => n.data).join(''));
  const start = charsBefore({ nodes, container: head.startContainer, offset: head.startOffset });
  const end = charsBefore({ nodes, container: tail.endContainer, offset: tail.endOffset });
  return {
    prefix: text.slice(Math.max(0, start - QUOTE_CONTEXT), start),
    suffix: text.slice(end, end + QUOTE_CONTEXT),
  };
}

const commonTail = (a: string, b: string): number => {
  let n = 0;
  while (n < a.length && n < b.length && a[a.length - 1 - n] === b[b.length - 1 - n]) n++;
  return n;
};

const commonHead = (a: string, b: string): number => {
  let n = 0;
  while (n < a.length && n < b.length && a[n] === b[n]) n++;
  return n;
};

/**
 * The one place under `root` that `exact` sits, or null. Several occurrences are told
 * apart by how much of the stored context surrounds each; a tie is null, never a guess.
 */
export function findQuote({ root, exact, quote }: { root: Node; exact: string; quote: TextQuote }): Range | null {
  const needle = stripSpace(exact);
  const doc = root.ownerDocument;
  if (!needle || !doc || (root.textContent?.length ?? 0) > MAX_ROOT_TEXT) return null;

  let text = '';
  const atNode: Text[] = [];
  const atOffset: number[] = [];
  for (const node of textNodes(root)) {
    for (let i = 0; i < node.data.length; i++) {
      const ch = node.data.charAt(i);
      if (SPACE.test(ch)) continue;
      text += ch;
      atNode.push(node);
      atOffset.push(i);
    }
  }

  const scored: Array<{ index: number; score: number }> = [];
  for (let i = text.indexOf(needle); i !== -1; i = text.indexOf(needle, i + 1)) {
    const before = text.slice(Math.max(0, i - quote.prefix.length), i);
    const after = text.slice(i + needle.length, i + needle.length + quote.suffix.length);
    scored.push({ index: i, score: commonTail(quote.prefix, before) + commonHead(quote.suffix, after) });
  }
  scored.sort((a, b) => b.score - a.score);
  const [best, runnerUp] = scored;
  if (!best) return null;
  if (runnerUp && (best.score === 0 || best.score === runnerUp.score)) return null;

  const end = best.index + needle.length - 1;
  const startNode = atNode[best.index];
  const startOffset = atOffset[best.index];
  const endNode = atNode[end];
  const endOffset = atOffset[end];
  if (!startNode || startOffset === undefined || !endNode || endOffset === undefined) return null;
  const range = doc.createRange();
  range.setStart(startNode, startOffset);
  range.setEnd(endNode, endOffset + 1);
  return range;
}

// Keyed like anchor.ts's memo: a found range is reused while it still spans the quote,
// a miss until the DOM changes or the anchor resolves to another element.
type QuoteMemo = { range: Range } | { failedGen: number; el: Element };
const QUOTE_MEMO = new WeakMap<AnchorTarget, QuoteMemo>();

function cachedQuote({
  target,
  el,
  exact,
  quote,
}: {
  target: AnchorTarget;
  el: Element;
  exact: string;
  quote: TextQuote;
}) {
  const memo = QUOTE_MEMO.get(target);
  if (memo && 'range' in memo) {
    const { range } = memo;
    if (
      range.startContainer.isConnected &&
      el.contains(range.startContainer) &&
      stripSpace(range.toString()) === stripSpace(exact)
    ) {
      return range;
    }
  } else if (memo && memo.el === el && memo.failedGen === anchorGeneration()) {
    return null;
  }
  const range = findQuote({ root: el, exact, quote });
  QUOTE_MEMO.set(target, range ? { range } : { failedGen: anchorGeneration(), el });
  return range;
}

/**
 * The selection's line boxes now, in doc px, measured from its words inside the anchored
 * element. Null when the element or the words cannot be found with confidence.
 */
export function quoteRects({
  target,
  exact,
  quote,
  fallback,
  ctx,
}: {
  target: AnchorTarget | undefined;
  exact: string;
  quote: TextQuote;
  fallback: { docX: number; docY: number };
  ctx?: AnchorContext;
}): { rects: SelectionRect[]; strategy: AnchorStrategy } | null {
  if (!target) return null;
  const anchor = resolveAnchorPoint(target, ctx, fallback);
  if (!anchor) return null;
  const range = cachedQuote({ target, el: anchor.el, exact, quote });
  if (!range) return null;
  const win = anchor.el.ownerDocument.defaultView ?? window;
  const o = scrollOffset(win);
  const rects: SelectionRect[] = [];
  for (const r of range.getClientRects()) {
    if (r.width > 0 && r.height > 0) rects.push({ x: r.x + o.x, y: r.y + o.y, width: r.width, height: r.height });
  }
  return rects.length ? { rects, strategy: anchor.strategy } : null;
}
