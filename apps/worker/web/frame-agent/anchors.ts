import { applyAnchorDelta } from '@ext/lib/anchor';
import { bumpAnchorGeneration } from '@ext/lib/anchor-generation';
import { scrollOffset } from '@ext/lib/scroller';
import { captureTarget, pickElementAtPoint } from '@ext/lib/selector';
import { FRAME_MESSAGE } from '../../shared/frame-names';
import type { AnchorJob, AnchorResult, FrameMessage, FrameViewport } from '../../shared/frame-protocol';
import { capturePageAnchorIn, isPagedDocument, resolvePageAnchor } from '../docAnchor';

/** A page anchor first, since it names its page; otherwise the element, falling back to the stored point. */
export function resolveJob({ job, doc }: { job: AnchorJob; doc: Document }): AnchorResult {
  const { id, target, pdf, docX, docY } = job;
  const page = pdf ? resolvePageAnchor({ doc, anchor: pdf }) : undefined;
  if (page) {
    return { id, x: page.x, y: page.y, dx: page.x - docX, dy: page.y - docY, scaleX: 1, scaleY: 1, strategy: 'page' };
  }
  const { x, y, dx, dy, scaleX, scaleY, strategy } = applyAnchorDelta(
    target,
    { docX, docY },
    { doc, win: doc.defaultView ?? undefined },
  );
  return { id, x, y, dx, dy, scaleX, scaleY, strategy };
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

  const viewport = (): FrameViewport => ({
    width: window.innerWidth,
    height: window.innerHeight,
    clientWidth: doc.documentElement?.clientWidth ?? window.innerWidth,
  });

  const push = () => {
    const results = jobs.map((job) => resolveJob({ job, doc }));
    const message: FrameMessage = { type: FRAME_MESSAGE.anchorsResolved, doc: docId, results, viewport: viewport() };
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
    orBody,
  }: {
    x: number;
    y: number;
    anchor?: { x: number; y: number };
    orBody: boolean;
  }) => {
    const at = anchor ?? { x, y };
    if (isPagedDocument(doc)) return { pdf: capturePageAnchorIn({ doc, ...at }) };
    const o = scrollOffset(window);
    const el = pickElementAtPoint(x - o.x, y - o.y, doc) ?? (orBody ? doc.body : null);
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
