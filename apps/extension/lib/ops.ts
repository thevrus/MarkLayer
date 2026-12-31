import { buildAnnotationsPrompt, openAnnotationCount } from '@marklayer/agent-tools/prompt';
import {
  applyOpPatch,
  type CaptureViewport,
  type CommentSpot,
  canBeSiteWide,
  isAnnotationOp,
  isReviewOp,
  isSettled,
  type PageAnchor,
  type Point,
  resolveOpStatus,
  scrubUnderRedactions,
  storedRedactionBox,
  type TargetElement,
  toggleReaction,
  translateOp,
} from '@marklayer/types/ops';
import type { ClientMsg } from '@marklayer/types/wire';
import { batch, computed, signal } from '@preact/signals';
import { nanoid } from 'nanoid';
import { track } from './analytics';
import { holdOp, patchHeld, shouldHold, takeHeld, tick, undoHeld } from './batch';
import { getCommentMeta } from './comment-meta';
import type { DraftStore } from './drafts';
import { type HostCapabilities, host } from './host-config';
import { localUser, signedBy } from './identity';
import { pageUrl } from './page-url';
import { color, lineWidth } from './prefs';
import { admitWrite } from './session-rights';
import { copyText, toast } from './toasts';
import { activeTool } from './tool-state';
import type {
  AreaOp,
  CommentOp,
  CommentPriority,
  CommentScope,
  CommentStatus,
  DrawOp,
  InspectOp,
  Mention,
  RedactOp,
  SelectionOp,
  SelectionRect,
} from './types';

let drafts: DraftStore | null = null;
let draftPagehideInstalled = false;

/** A page going away will not see the debounce fire: the last half-second of drawing is otherwise what a closed tab loses. */
function flushDraftsOnPagehide() {
  drafts?.flush();
}

/** Only a host that later restores opens a store: writing a draft nothing reads is IndexedDB churn on someone's page. */
export function openDrafts(create: HostCapabilities['drafts']) {
  drafts =
    create?.({
      key: () => `ml-draft-${pageUrl()}`,
      getOps: () => operations.value,
      setOps: (ops) => {
        operations.value = ops;
      },
      notify: (msg) => toast(msg, { duration: 2500 }),
    }) ?? null;
  if (drafts && !draftPagehideInstalled) {
    window.addEventListener('pagehide', flushDraftsOnPagehide);
    draftPagehideInstalled = true;
  }
}

export const restoreDraft = () => drafts?.restore();

export const operations = signal<DrawOp[]>([]);
export const undoStack = signal<(DrawOp | { type: 'clear'; ops: DrawOp[] })[]>([]);
export const commentCounter = computed(() => comments.value.length);

/** What can happen to the op list: the socket's own vocabulary, so a local edit and a peer's are one thing. */
export type OpChange = Extract<ClientMsg, { type: 'op' | 'update_op' | 'undo' | 'clear' }>;

/** A local change on its way out, already wire-shaped. Set by `connectRoom` while a socket is open. */
export const onChange = signal<((change: OpChange) => void) | null>(null);

/** Peers' strokes reach us unsigned (the schema has no author on a mark), which `isUndoable` would read as mine. */
const peerMarks = new Set<string>();

function isSigned(op: DrawOp): boolean {
  return 'authorId' in op && Boolean(op.authorId);
}

/** To peers and the draft together: forgetting the save loses the edit on reload. */
function emit(change: OpChange) {
  onChange.value?.(change);
  if (change.type === 'clear') drafts?.clear();
  else drafts?.scheduleSave();
}

/**
 * The one writer of `operations` once it is live. A patch is re-validated first, so
 * one that would break the op never lands or leaves this tab, whoever sent it. Local
 * changes go on to the wire and the draft, unless this session may not write: the
 * room would refuse them, so they never show here either. False when nothing changed.
 */
export function applyChange(change: OpChange, { origin }: { origin: 'local' | 'remote' }): boolean {
  if (origin === 'local' && !admitWrite()) return false;
  const ops = operations.value;
  switch (change.type) {
    case 'op':
      if (ops.some((o) => o.id === change.op.id)) return false;
      if (origin === 'remote' && !isSigned(change.op)) peerMarks.add(change.op.id);
      operations.value = [...ops, change.op];
      break;
    case 'update_op': {
      const index = ops.findIndex((o) => o.id === change.opId);
      const merged = index < 0 ? null : applyOpPatch({ op: ops[index], patch: change.patch });
      if (!merged) return false;
      const next = ops.slice();
      next[index] = merged;
      operations.value = next;
      break;
    }
    case 'undo':
      if (!ops.some((o) => o.id === change.opId)) return false;
      operations.value = ops.filter((o) => o.id !== change.opId);
      break;
    case 'clear':
      operations.value = [];
      break;
  }
  if (origin === 'local') emit(change);
  return true;
}

/** Open annotations a copy-for-AI would carry; the toolbar and panel disable their button at zero. */
export const openAnnotationTotal = computed(() => openAnnotationCount(operations.value));

export function copyOpenAnnotations({ ops, url }: { ops: DrawOp[]; url?: string }) {
  const prompt = buildAnnotationsPrompt({ url, ops, apiBase: host.origin });
  if (!prompt) {
    toast('No open annotations to copy');
    return;
  }
  const n = openAnnotationCount(ops);
  copyText(prompt, `Copied ${n} annotation${n === 1 ? '' : 's'} for AI!`);
}

// Single-pass partition of operations into comments, selections, areas, inspects, root comments, and reply map
const _opIndex = computed(() => {
  const allComments: CommentOp[] = [];
  const allSelections: SelectionOp[] = [];
  const allAreas: AreaOp[] = [];
  const allInspects: InspectOp[] = [];
  const roots: CommentOp[] = [];
  const replies = new Map<string, CommentOp[]>();
  for (const op of operations.value) {
    if (op.tool === 'comment') {
      allComments.push(op);
      if (op.parentId) {
        let arr = replies.get(op.parentId);
        if (!arr) {
          arr = [];
          replies.set(op.parentId, arr);
        }
        arr.push(op);
      } else {
        roots.push(op);
      }
    } else if (op.tool === 'selection') {
      allSelections.push(op);
    } else if (op.tool === 'area') {
      allAreas.push(op);
    } else if (op.tool === 'inspect') {
      allInspects.push(op);
    }
  }
  return { allComments, allSelections, allAreas, allInspects, roots, replies };
});

export const comments = computed(() => _opIndex.value.allComments);
export const selections = computed(() => _opIndex.value.allSelections);
export const areas = computed(() => _opIndex.value.allAreas);
export const inspects = computed(() => _opIndex.value.allInspects);
export const redacts = computed(() => operations.value.filter((op): op is RedactOp => op.tool === 'redact'));
export const rootComments = computed(() => _opIndex.value.roots);

export function getReplies(parentId: string): CommentOp[] {
  return _opIndex.value.replies.get(parentId) ?? [];
}

/** Commit an op. 'held' when batch mode kept the note back until Send, 'refused' on a view-only session. */
export function pushOp(op: DrawOp): 'held' | 'sent' | 'refused' {
  if (!admitWrite()) return 'refused';
  const signed = signedOp(op);
  if (shouldHold(signed)) {
    holdOp(signed);
    return 'held';
  }
  commitOp(signed);
  return 'sent';
}

let placeRedactions: (() => SelectionRect[]) | null = null;

/** The host's live placement of the room's redactions, in document px; returns its removal. */
export function provideRedactionBoxes(place: () => SelectionRect[]): () => void {
  placeRedactions = place;
  return () => {
    if (placeRedactions === place) placeRedactions = null;
  };
}

/** A box over any page, for when the live placement fails: scrub rather than guess. */
const EVERYWHERE: SelectionRect = { x: -1e9, y: -1e9, width: 2e9, height: 2e9 };

/** Stored and live boxes both, so a redaction that moved with its element still scrubs. */
function redactionBoxesNow(): SelectionRect[] {
  const stored = redacts.peek().map(storedRedactionBox);
  if (!stored.length) return stored;
  try {
    return [...stored, ...(placeRedactions?.() ?? [])];
  } catch {
    return [EVERYWHERE];
  }
}

/**
 * Every op this person authors carries who: ⌘Z and a rename both find their work by
 * `authorId`. And none carries page content from under a redaction: this is the one
 * door both hosts' new ops pass through.
 */
const signedOp = (raw: DrawOp): DrawOp => {
  const op = scrubUnderRedactions({ op: raw, boxes: redactionBoxesNow() });
  return isSigned(op) ? op : { ...op, ...signedBy() };
};

/** When each op landed on the shared batch clock, so ⌘Z can tell a held note from a newer stroke. */
const committedAt = new Map<string, number>();

/** An op the app places itself (the landing's demo marks): in the document, but never counted as somebody annotating. */
export function placeOp(op: DrawOp): boolean {
  if (!admitWrite()) return false;
  committedAt.set(op.id, tick());
  if (undoStack.value.length) undoStack.value = [];
  return applyChange({ type: 'op', op }, { origin: 'local' });
}

/** `pushOp` without batch holding, for ops the user already chose to send. False when refused. */
export function commitOp(op: DrawOp): boolean {
  const signed = signedOp(op);
  if (!placeOp(signed)) return false;
  track('annotation_created', { tool: signed.tool, reply: 'parentId' in signed && Boolean(signed.parentId) });
  host.actions.onOpMade?.(signed);
  return true;
}

/**
 * Release the held batch to the room in creation order, then leave the tool.
 * Comment numbers are assigned here: while held they all read the same count.
 */
export function sendHeld() {
  // Before the batch is taken: refused, the notes stay held rather than vanish.
  if (!admitWrite()) return;
  const held = takeHeld();
  if (!held.length) return;
  let num = commentCounter.value;
  batch(() => {
    for (const op of held) commitOp(op.tool === 'comment' ? { ...op, num: ++num } : op);
  });
  activeTool.value = 'navigate';
}

export function pushReply({
  parent,
  text,
  mentions,
  attachments,
}: {
  /** What the reply hangs off: its id, plus the document point it inherits. */
  parent: { id: string; x: number; y: number };
  text: string;
  mentions?: Mention[];
  /** Upload ids of screenshots attached to this reply. */
  attachments?: string[];
}) {
  const op: CommentOp = {
    id: nanoid(),
    tool: 'comment',
    num: commentCounter.value + 1,
    text,
    x: parent.x,
    y: parent.y,
    color: color.value,
    lineWidth: lineWidth.value,
    ts: Date.now(),
    parentId: parent.id,
    ...signedBy(),
    mentions: mentions?.length ? mentions : undefined,
    attachments: attachments?.length ? attachments : undefined,
    meta: getCommentMeta(),
  };
  pushOp(op);
}

export function setOpStatus(opId: string, status: CommentStatus) {
  const op = operations.value.find((o) => o.id === opId);
  if (!op || !isAnnotationOp(op) || resolveOpStatus(op) === status) return;
  // `resolved` is the pre-`status` boolean. Kept in step so a peer or an export
  // still reading it doesn't disagree with the status beside it. Approved counts
  // as resolved here: to a reader that only knows the boolean, a signed-off thread
  // is a finished one.
  const patch = op.tool === 'comment' ? { status, resolved: isSettled(status) } : { status };
  if (!applyChange({ type: 'update_op', opId, patch }, { origin: 'local' })) return;
  // The triage half of the product: whether shared annotations get worked, or just left.
  track('annotation_status_changed', { status });
}

/** Patch any op here and on the wire. Re-validated first, so a patch that breaks the op never leaves this tab. */
export function patchOp({ opId, patch }: { opId: string; patch: Record<string, unknown> }): boolean {
  if (patchHeld({ id: opId, patch })) return true;
  return applyChange({ type: 'update_op', opId, patch }, { origin: 'local' });
}

/**
 * The patch that re-anchors a dropped pin. Null when the drop lost an anchor kind the
 * pin had: an unset key never survives JSON, so peers would keep the old anchor and
 * draw the pin back where it was.
 */
export function pinMovePatch({
  op,
  to,
  anchors,
  captureViewport,
}: {
  op: Pick<CommentOp, 'target' | 'pdf' | 'pdfEnd'>;
  /** With its region at the size it shows now: the new anchor scales from here, not from the first capture. */
  to: CommentSpot;
  anchors: { target?: TargetElement; pdf?: PageAnchor; pdfEnd?: PageAnchor };
  captureViewport: CaptureViewport;
}): Record<string, unknown> | null {
  if ((op.target && !anchors.target) || (op.pdf && !anchors.pdf) || (op.pdfEnd && !anchors.pdfEnd)) return null;
  return { ...to, ...anchors, captureViewport };
}

/** Re-anchor a dropped pin here and on the wire. False when refused, or when the drop lost the pin's anchor. */
export function movePin({ opId, ...drop }: { opId: string } & Omit<Parameters<typeof pinMovePatch>[0], 'op'>): boolean {
  const op = operations.value.find((o) => o.id === opId);
  if (op?.tool !== 'comment') return false;
  const patch = pinMovePatch({ op, ...drop });
  if (!patch) return false;
  // A pin dropped onto a redaction must not carry the hidden element's text out, as a new one would not.
  const scrubbed = scrubUnderRedactions({
    op: { ...op, ...drop.anchors, ...drop.to },
    boxes: redactionBoxesNow(),
  });
  const target = 'target' in scrubbed ? scrubbed.target : undefined;
  return patchOp({ opId, patch: target ? { ...patch, target } : patch });
}

/** Toggle the local user's emoji on a comment or reply; the whole list ships as the patch. */
export function toggleOpReaction({ opId, emoji }: { opId: string; emoji: string }) {
  const op = operations.value.find((o) => o.id === opId);
  if (!op || !isAnnotationOp(op)) return;
  const reactions = toggleReaction({ reactions: op.reactions, emoji, by: { id: localUser.id, name: localUser.name } });
  if (!patchOp({ opId, patch: { reactions } })) return;
  track('annotation_reacted', { emoji, on: reactions.length > (op.reactions?.length ?? 0) });
}

/** Set the annotation's triage priority; undefined clears it. */
export function setOpPriority({ opId, priority }: { opId: string; priority: CommentPriority | null }) {
  const op = operations.value.find((o) => o.id === opId);
  if (!op || !isAnnotationOp(op) || (op.priority ?? null) === priority) return;
  if (!applyChange({ type: 'update_op', opId, patch: { priority } }, { origin: 'local' })) return;
  track('annotation_prioritized', { priority: priority ?? 'none' });
}

/** Show a comment on every page of its site, or only its own again. It needs an element to find there. */
export function setOpScope({ opId, scope }: { opId: string; scope: CommentScope }) {
  const op = operations.value.find((o) => o.id === opId);
  if (!op || !canBeSiteWide(op) || (op.scope ?? 'page') === scope) return;
  if (!applyChange({ type: 'update_op', opId, patch: { scope } }, { origin: 'local' })) return;
  track('comment_scope_set', { scope });
}

/** Assign the annotation's thread to a person by display name; null clears it. */
export function setOpAssignee({ opId, assignee }: { opId: string; assignee: string | null }) {
  const op = operations.value.find((o) => o.id === opId);
  if (!op || !isAnnotationOp(op) || (op.assignee ?? null) === assignee) return;
  if (!applyChange({ type: 'update_op', opId, patch: { assignee } }, { origin: 'local' })) return;
  track('annotation_assigned', { cleared: assignee === null });
}

/** Bumped on undo/redo to trigger a canvas flash */
export const undoRedoFlash = signal(0);

const isUndoable = (op: DrawOp | undefined) =>
  op !== undefined &&
  !isReviewOp(op) &&
  !peerMarks.has(op.id) &&
  (!('authorId' in op) || !op.authorId || op.authorId === localUser.id);

export function undo() {
  // Counted as an intent: a press with nothing to undo is still someone reaching for it.
  track('history_action', { action: 'undo' });
  // Before the stack moves: a refused undo must not leave a redo behind.
  if (!admitWrite()) return;
  const mine = operations.value.filter(isUndoable).pop();
  if (undoHeld({ after: (mine && committedAt.get(mine.id)) ?? 0 })) return;
  const ops = operations.value;
  const stack = undoStack.value;
  // While the guide tool is active, ⌘Z pops the most recent guide op specifically —
  // even if a non-guide op was added later — so guide scratch work feels independent.
  const guide = activeTool.value === 'guide' ? ops.filter((op) => op.tool === 'guide').pop() : undefined;
  const last = stack[stack.length - 1];
  if (!guide && !ops.length && last && 'type' in last) {
    operations.value = last.ops;
    undoStack.value = stack.slice(0, -1);
    // The clear already emptied the room and deleted the draft; the wire has no bulk restore.
    for (const op of last.ops) emit({ type: 'op', op });
    return;
  }
  // ⌘Z takes back my own marks: a peer's comment, ballot or the agent's checklist can land after my last one.
  const removed = guide ?? mine;
  if (!removed) return;
  undoStack.value = [...stack, removed];
  applyChange({ type: 'undo', opId: removed.id }, { origin: 'local' });
  undoRedoFlash.value++;
}

export function redo() {
  track('history_action', { action: 'redo' });
  if (!admitWrite()) return;
  const stack = undoStack.value;
  const last = stack[stack.length - 1];
  if (!last || 'type' in last) return;
  undoStack.value = stack.slice(0, -1);
  // Undo deleted it from the room, so redo has to push it back like a new op.
  applyChange({ type: 'op', op: last }, { origin: 'local' });
  undoRedoFlash.value++;
}

export function clearAll() {
  const ops = operations.value;
  if (!ops.length || !admitWrite()) return;
  if (!confirm('Clear all annotations on this page? Undo brings them back.')) return;
  track('history_action', { action: 'clear', ops: ops.length });
  undoStack.value = [...undoStack.value, { type: 'clear' as const, ops: structuredClone(ops) }];
  applyChange({ type: 'clear' }, { origin: 'local' });
}

/** Take an op off the page and out of the room, reporting nothing: guides count through their own events. */
export function removeOp(id: string) {
  applyChange({ type: 'undo', opId: id }, { origin: 'local' });
}

/** Remove a single op by id. Mirrors `undo` on the wire so peers see it. */
export function deleteOp(id: string) {
  const op = operations.value.find((o) => o.id === id);
  if (!op) return;
  removeOp(id);
  track('annotation_deleted', { tool: op.tool });
}

/** Down-right nudge on a duplicate, so the copy reads as a new object, not a redraw. */
const DUPLICATE_OFFSET = 12;

/**
 * Figma's ⌘D. Annotations have no selection model yet, so this duplicates the most
 * recent duplicable op — the one Figma would have left selected right after you drew
 * it. Repeat presses cascade, because each copy becomes the new most-recent op.
 */
export function duplicateLastOp() {
  // Walked backwards in place: the hit is almost always the last element, and
  // `operations` runs to hundreds of ops that a copy-then-reverse would touch twice.
  const ops = operations.value;
  for (let i = ops.length - 1; i >= 0; i--) {
    const op = ops[i];
    const moved = op && translateOp({ op, dx: DUPLICATE_OFFSET, dy: DUPLICATE_OFFSET });
    if (!moved) continue;
    // The element anchor is dropped: re-resolving it would snap the copy back onto
    // the original and eat the offset.
    // So is the signature: the copy is mine even when the original was a peer's.
    const copy = { ...moved, id: nanoid(), target: undefined, authorId: undefined };
    // An area op carries a `ts`, and the copy was made now, not when the original was.
    pushOp(copy.tool === 'area' ? { ...copy, ts: Date.now() } : copy);
    return;
  }
  toast('Nothing to duplicate', { duration: 1800 });
}
