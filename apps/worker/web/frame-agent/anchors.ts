import { applyAnchorDelta, isAnchorLost } from '@ext/lib/anchor';
import { bumpAnchorGeneration } from '@ext/lib/anchor-generation';
import { frameScroller, scrollOffset } from '@ext/lib/scroller';
import { captureTarget, pickElementAtPoint } from '@ext/lib/selector';
import { quoteRects } from '@ext/lib/text-quote';
import { FRAME_MESSAGE } from '../../shared/frame-names';
import type { AnchorJob, AnchorResult, FrameMessage, FrameViewport } from '../../shared/frame-protocol';
import { capturePageAnchorIn, isPagedDocument, resolvePageAnchor } from '../docAnchor';
import { heldTracker } from './held';

/** A page anchor first, since it names its page; otherwise the element, falling back to the stored point. */
export function resolveJob({ job, doc }: { job: AnchorJob; doc: Document }): AnchorResult {
  const { id, pdf, docX, docY } = job;
  const target = anchoredOutsideFrame({ doc, target: job.target }) ? undefined : job.target;
  const page = pdf ? resolvePageAnchor({ doc, anchor: pdf }) : undefined;
  if (page) {
    return { id, x: page.x, y: page.y, dx: page.x - docX, dy: page.y - docY, scaleX: 1, scaleY: 1, strategy: 'page' };
  }
  const ctx = { doc, win: doc.defaultView ?? undefined };
  const { x, y, dx, dy, scaleX, scaleY, strategy, hidden } = applyAnchorDelta(target, { docX, docY }, ctx);
  // Until the page has loaded, a missing element may just be late.
  const lost =
    (doc.readyState === 'complete' && isAnchorLost({ target, strategy, fallback: { docX, docY } })) || undefined;
  // A PDF's text layer is rebuilt on every zoom; its selections keep scaling stored boxes.
  const found =
    job.quote &&
    !isPagedDocument(doc) &&
    quoteRects({ target, exact: job.quote.exact, quote: job.quote.context, fallback: { docX, docY }, ctx });
  return found
    ? { id, x, y, dx, dy, scaleX, scaleY, strategy, rects: found.rects }
    : { id, x, y, dx, dy, scaleX, scaleY, strategy, lost, hidden };
}

/**
 * Whether the target sits on or around the iframe the page scrolls in: that element never moves, so
 * anchoring to it would pin the mark to the screen while the content scrolls under it.
 */
function anchoredOutsideFrame({ doc, target }: { doc: Document; target: AnchorJob['target'] }): boolean {
  const frame = frameScroller(doc);
  if (!frame || !target?.selector) return false;
  try {
    return !!doc.querySelector(target.selector)?.contains(frame);
  } catch {
    return false;
  }
}

/**
 * Keeps the viewer's anchors resolved against this page and pushes them when they move: on a mutation,
 * a resize, a late load, and a scroll, which moves anything fixed, sticky or in a scrolled container.
 */
export function anchorKeeper({
  doc,
  docId,
  post,
}: {
  doc: Document;
  docId: string;
  post: (message: FrameMessage) => void;
}) {
  let jobs: AnchorJob[] = [];
  let last = '';
  const heldAt = heldTracker();

  const viewport = (): FrameViewport => ({
    width: window.innerWidth,
    height: window.innerHeight,
    clientWidth: doc.documentElement?.clientWidth ?? window.innerWidth,
  });

  const push = () => {
    const results = jobs.map((job) => resolveJob({ job, doc }));
    const held = heldAt({ results, scrollY: scrollOffset(window).y });
    const message: FrameMessage = {
      type: FRAME_MESSAGE.anchorsResolved,
      doc: docId,
      results,
      viewport: viewport(),
      held,
    };
    const key = JSON.stringify(message);
    if (key === last) return;
    last = key;
    post(message);
  };

  /** The layout moved: a cached miss may resolve now, and every hit may sit elsewhere. */
  const relayout = () => {
    bumpAnchorGeneration();
    push();
  };

  const pick = ({
    x,
    y,
    anchor,
    end,
    orBody,
  }: {
    x: number;
    y: number;
    anchor?: { x: number; y: number };
    end?: { x: number; y: number };
    orBody: boolean;
  }) => {
    const at = anchor ?? { x, y };
    if (isPagedDocument(doc)) {
      return { pdf: capturePageAnchorIn({ doc, ...at }), pdfEnd: end && capturePageAnchorIn({ doc, ...end }) };
    }
    const o = scrollOffset(window);
    const frame = frameScroller(doc);
    const picked = pickElementAtPoint(x - o.x, y - o.y, doc);
    // Over the frame the page scrolls in, the stored point is the only anchor that scrolls with it.
    if (frame && (!picked || picked.contains(frame))) return { target: undefined };
    const el = picked ?? (orBody ? doc.body : null);
    return { target: el ? captureTarget({ el, anchor: at }) : undefined };
  };

  return {
    setJobs: (next: AnchorJob[]) => {
      jobs = next;
      push();
    },
    relayout,
    /** Re-place without invalidating the cache; the dedupe keeps a static page silent. */
    push,
    pick,
  };
}
