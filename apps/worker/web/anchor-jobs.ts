import { type AnchorStrategy, type AnchorTarget, boxFromDelta, scaleRegion } from '@ext/lib/anchor';
import type { RedactOp } from '@ext/lib/types';
import {
  type CommentOp,
  type CommentRegion,
  type PageAnchor,
  regionEnd,
  type SelectionRect,
  type TextQuote,
} from '@marklayer/types/ops';
import type { AnchorJob, AnchorResult } from '../shared/frame-protocol';
import { type Placed, placeOnPage } from './redactions';

export type Resolved = ReadonlyMap<string, AnchorResult>;

/** A site-wide comment mirrored from another page: its own key, as its op id belongs to that page's room. */
export const siteJobId = (id: string) => `site:${id}`;
/** The far corner's page anchor of a redaction or a comment's region, the second of its two jobs on a document. */
export const endJobId = (id: string) => `${id}:end`;

/** Only what re-anchoring reads: the rest of a target (its markdown, its styles) stays out of every message. */
function anchorTarget(t: AnchorTarget | undefined): AnchorTarget | undefined {
  if (!t) return undefined;
  const { selector, tag, rect, offsetX, offsetY, text } = t;
  return { selector, tag, rect, offsetX, offsetY, text };
}

export function anchorJob({
  id,
  target,
  pdf,
  docX,
  docY,
  quote,
}: {
  id: string;
  target?: AnchorTarget;
  pdf?: PageAnchor;
  docX: number;
  docY: number;
  quote?: AnchorJob['quote'];
}): AnchorJob {
  return { id, target: anchorTarget(target), pdf, docX, docY, quote };
}

interface Point {
  x: number;
  y: number;
}

/** Where an anchor's point is now, or the stored point until the page has answered for it. */
export function pointAt({ resolved, id, at }: { resolved: Resolved; id: string; at: Point }) {
  const r = resolved.get(id);
  return r ? { x: r.x, y: r.y, strategy: r.strategy, hidden: r.hidden } : { x: at.x, y: at.y, strategy: null };
}

const NO_DELTA = { dx: 0, dy: 0, scaleX: 1, scaleY: 1, strategy: null } satisfies Pick<
  AnchorResult,
  'dx' | 'dy' | 'scaleX' | 'scaleY'
> & { strategy: AnchorStrategy | null };

/** An anchor's move since capture, or none until the page has answered for it. */
export const deltaOf = ({ resolved, id }: { resolved: Resolved; id: string }) => resolved.get(id) ?? NO_DELTA;

/** A page anchor's point now; undefined until its page has answered for it. */
const pageCorner = ({ resolved, id }: { resolved: Resolved; id: string }) => {
  const r = resolved.get(id);
  return r?.strategy === 'page' ? { x: r.x, y: r.y } : undefined;
};

/** A comment's region at the size it has now: between its two page anchors on a document, else scaled with its element. */
export function regionNow({
  op,
  resolved,
}: {
  op: Pick<CommentOp, 'id' | 'region'>;
  resolved: Resolved;
}): CommentRegion | undefined {
  const pin = pageCorner({ resolved, id: op.id });
  const end = pageCorner({ resolved, id: endJobId(op.id) });
  if (op.region && pin && end) return { width: Math.abs(pin.x - end.x), height: Math.abs(end.y - pin.y) };
  return scaleRegion({ region: op.region, delta: deltaOf({ resolved, id: op.id }) });
}

/** A redaction on the page now: by its two page anchors on a document, else like an area. */
export function placeRedaction({
  op,
  resolved,
  frameWidth,
}: {
  op: RedactOp;
  resolved: Resolved;
  frameWidth: number;
}): Placed {
  if (op.pdf) {
    return placeOnPage({
      op,
      resolve: (anchor) =>
        anchor === op.pdf
          ? pageCorner({ resolved, id: op.id })
          : anchor === op.pdfEnd
            ? pageCorner({ resolved, id: endJobId(op.id) })
            : undefined,
      frameWidth,
    });
  }
  return boxFromDelta({ ...op, delta: deltaOf({ resolved, id: op.id }) });
}

/** Every job a set of ops needs, one per anchored point. */
export function opAnchorJobs({
  comments,
  site,
  areas,
  selections,
  redacts,
}: {
  comments: ReadonlyArray<Pick<CommentOp, 'id' | 'target' | 'pdf' | 'pdfEnd' | 'x' | 'y' | 'region'>>;
  site: ReadonlyArray<{ id: string; target?: AnchorTarget; x: number; y: number }>;
  areas: ReadonlyArray<{
    id: string;
    target?: AnchorTarget;
    startX: number;
    startY: number;
    endX: number;
    endY: number;
  }>;
  selections: ReadonlyArray<{
    id: string;
    target?: AnchorTarget;
    rects: readonly SelectionRect[];
    text: string;
    quote?: TextQuote;
  }>;
  redacts: readonly RedactOp[];
}): AnchorJob[] {
  const jobs: AnchorJob[] = [];
  for (const op of comments) {
    jobs.push(anchorJob({ id: op.id, target: op.target, pdf: op.pdf, docX: op.x, docY: op.y }));
    const end = regionEnd(op);
    if (op.pdfEnd && end) jobs.push(anchorJob({ id: endJobId(op.id), pdf: op.pdfEnd, docX: end.x, docY: end.y }));
  }
  for (const op of site) jobs.push(anchorJob({ id: siteJobId(op.id), target: op.target, docX: op.x, docY: op.y }));
  for (const op of areas) {
    const docX = Math.min(op.startX, op.endX);
    const docY = Math.min(op.startY, op.endY);
    jobs.push(anchorJob({ id: op.id, target: op.target, docX, docY }));
  }
  for (const op of selections) {
    const first = op.rects[0];
    if (!first) continue;
    const quote = op.quote && { exact: op.text, context: op.quote };
    jobs.push(anchorJob({ id: op.id, target: op.target, docX: first.x, docY: first.y, quote }));
  }
  for (const op of redacts) {
    const docX = Math.min(op.startX, op.endX);
    const docY = Math.min(op.startY, op.endY);
    jobs.push(anchorJob({ id: op.id, target: op.target, pdf: op.pdf, docX, docY }));
    if (op.pdfEnd) {
      const endX = Math.max(op.startX, op.endX);
      const endY = Math.max(op.startY, op.endY);
      jobs.push(anchorJob({ id: endJobId(op.id), pdf: op.pdfEnd, docX: endX, docY: endY }));
    }
  }
  return jobs;
}
