import { areas, getReplies, inspects, operations, rootComments } from '@ext/lib/ops';
import { getCommentStatus } from '@ext/lib/status-ui';
import type { AreaOp, CommentOp, InspectOp, SelectionOp, TextOp } from '@ext/lib/types';
import { type AnnotationOp, opAnchor, opVideoTime } from '@marklayer/types/ops';
import { commentFilter } from './ui-state';

// `opAnchor` lives in packages/types — the MCP server needs the same answer, and
// two copies of it had already drifted on right-to-left area drags.
export { opAnchor };

/** One row of the annotation panel, and one step of its detail view. */
export type AnnotationItem =
  | { kind: 'comment'; op: CommentOp; replyCount: number }
  | { kind: 'text'; op: TextOp }
  | { kind: 'selection'; op: SelectionOp }
  | { kind: 'area'; op: AreaOp }
  | { kind: 'inspect'; op: InspectOp };

/** Every annotation in the room, top of the page first, or as it plays on a video. The panel and the ⌘K list both read this one answer. */
export function collectAnnotationItems(): AnnotationItem[] {
  const items: AnnotationItem[] = rootComments.value.map((op) => ({
    kind: 'comment',
    op,
    replyCount: getReplies(op.id).length,
  }));
  for (const op of operations.value) {
    if (op.tool === 'text') items.push({ kind: 'text', op });
    else if (op.tool === 'selection') items.push({ kind: 'selection', op });
  }
  for (const op of areas.value) items.push({ kind: 'area', op });
  for (const op of inspects.value) items.push({ kind: 'inspect', op });
  return items
    .map((item) => ({ item, time: opVideoTime(item.op) ?? 0, y: itemAnchor(item).y }))
    .sort((a, b) => a.time - b.time || a.y - b.y)
    .map(({ item }) => item);
}

/**
 * The panel's list: every item, with comments narrowed by the status filter the
 * panel applies (other kinds carry no status filter there and always show).
 */
export function visibleAnnotationItems(): AnnotationItem[] {
  const filter = commentFilter.value;
  return collectAnnotationItems().filter(
    (item) => item.kind !== 'comment' || filter === 'all' || getCommentStatus(item.op) === filter,
  );
}

/**
 * The item one step from `focusedId` in `items`, or null at either end — stepping
 * stops rather than wraps. Nothing focused (or filtered out) starts at the first
 * item going down and the last going up, so J/K always land somewhere.
 */
export function stepTarget({
  items,
  focusedId,
  delta,
}: {
  items: AnnotationItem[];
  focusedId: string | null;
  delta: 1 | -1;
}): AnnotationItem | null {
  const at = items.findIndex((item) => item.op.id === focusedId);
  if (at === -1) return (delta > 0 ? items.at(0) : items.at(-1)) ?? null;
  // Index, not `.at()`: a negative `.at()` wraps to the last item instead of stopping.
  return items[at + delta] ?? null;
}

/**
 * Where the viewport scrolls to reveal this annotation. The list also sorts on
 * `y`, so a row and the "Go to" that row offers can't drift apart.
 */
export function itemAnchor(item: AnnotationItem): { x: number; y: number } {
  return item.kind === 'text' ? { x: item.op.x, y: item.op.y } : opAnchor(item.op);
}

/** What the detail header calls this annotation. Selections rename themselves once they carry an edit. */
export function itemLabel(item: AnnotationItem): string {
  return item.kind === 'text' ? 'Text' : opLabel(item.op);
}

/**
 * `opAnchor` above and the two projections below answer "where is it", "what is
 * it called" and "what does it say" for any annotation. The panel and the board
 * both render those answers, and each deriving them separately is how the two
 * views came to disagree about what a selection is called.
 */
export function opLabel(op: AnnotationOp): string {
  if (op.tool === 'comment') return `Comment ${op.num}`;
  // A selection carrying a replacement is a copy edit, and the surfaces should
  // say which it is: the two want different things from whoever picks it up.
  if (op.tool === 'selection') return op.suggestion ? 'Text edit' : 'Selection';
  if (op.tool === 'area') return 'Area';
  return 'Element';
}

/** One line of the annotation's own words, or empty when it has none yet. */
export function opBody(op: AnnotationOp): string {
  if (op.tool === 'comment') return op.text;
  if (op.tool === 'area') return op.comment ?? '';
  if (op.tool === 'selection') return op.comment || op.suggestion || op.text;
  return op.comment || op.selector;
}
