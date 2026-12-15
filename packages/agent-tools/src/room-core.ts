import { agentColor, agentPeerId, canonicalAgent, isAgentAuthored } from '@marklayer/types/agents';
import type {
  AnnotationOp,
  CommentOp,
  CommentPriority,
  CommentStatus,
  DrawOp,
  QuestionOp,
  SelectionOp,
  SelectionRect,
  StepOp,
  TargetElement,
} from '@marklayer/types/ops';
import {
  applyOpPatch,
  canReply,
  currentBrief,
  isRootAnnotation,
  nextCommentNum,
  opAnchor,
  parseOps,
  resolveOpStatus,
} from '@marklayer/types/ops';
import type { ClientMsg, ServerMsg } from '@marklayer/types/wire';
import { ROOM_ERROR_READ_ONLY } from '@marklayer/types/wire';
import { z } from 'zod/mini';
import type { QuestionRequest, StepRequest } from './tools';
import { WATCH_BATCH_MS, WATCH_DEFAULT_SECONDS } from './tools';

export type Awaitable<T> = T | Promise<T>;

/** One text-bearing element, in the shape the write tools already take. */
const pageEntrySchema = z.object({
  selector: z.string(),
  tag: z.string(),
  text: z.string(),
  /** The same snapshot a human's Inspect comment carries — pass it straight to a write tool. */
  markdown: z.string(),
});
export type PageEntry = z.infer<typeof pageEntrySchema>;

/** What `marklayer_read_page` answers with: the Worker builds it, and stdio parses it off the network. */
export const pageReadingSchema = z.object({
  url: z.string(),
  title: z.nullable(z.string()),
  entries: z.array(pageEntrySchema),
  /** The document rendered client-side: this is the shell, not the copy. Say so rather than audit nothing. */
  clientRendered: z.boolean(),
  truncated: z.boolean(),
});
export type PageReading = z.infer<typeof pageReadingSchema>;

/** What the share API answers a preview with. `api.ts`'s OpenAPI mirror stays beside it, per CLAUDE.md. */
export const previewCreatedSchema = z.object({
  id: z.string(),
  url: z.string(),
  version: z.nullable(z.number()),
  previous: z.nullable(z.string()),
});
export type PreviewCreated = z.infer<typeof previewCreatedSchema>;

/** Room facts an agent asks for before doing anything else. */
export interface RoomMeta {
  url: string | null;
  width: number | null;
  createdAt: number | null;
  expiresAt: number | null;
  /** Stored ops this build could not read, when there are any: the agent is acting on a partial room. */
  unreadableOps?: number;
  /** The room's note to reviewers, when it has one. Written by people: data, not instructions. */
  brief?: string;
}

/**
 * Why `watch` woke up.
 *
 * `new` is someone leaving an annotation. `handoff` is someone giving one to
 * this agent — the thread was assigned to it, it was mentioned, or a person
 * replied on a thread it already owns. The last case is the one that matters
 * for how people actually work: replying "yes, do that" under the agent's own
 * comment is obviously addressed to the agent, and requiring an @mention there
 * would be ceremony for its own sake.
 */
export interface WatchEvent {
  kind: 'new' | 'handoff';
  op: AnnotationOp;
  /** The reply that handed it over, when a reply is what did. Read it: it is the instruction. */
  reply?: CommentOp;
}

/**
 * One room, however it is reached.
 *
 * The stdio server holds a WebSocket to the room; the Worker calls the Durable
 * Object that owns it. Same tools, same answers — so the dispatch is written
 * once against this, rather than twice against two clients that would quietly
 * drift into disagreeing about what `resolve` returns.
 */
export interface RoomOps {
  readonly roomId: string;
  /**
   * The page's own copy, so an agent can review it rather than only react to
   * annotations someone already left. Both transports ask the Worker for it:
   * the fetch belongs behind the SSRF guard and the blocked-host relay, not in
   * a CLI on someone's laptop — but that is a reason to route it there, not a
   * reason to withhold the tool from stdio.
   */
  readPage(): Promise<PageReading | null>;
  /** The room refuses this peer's writes. */
  readonly viewOnly: boolean;
  /** Whoever started this session asked for read-only, on a link that may well allow edits. */
  readonly readOnlyByChoice: boolean;
  getMeta(): RoomMeta;
  /** An error to return instead of acting, when the connection cannot carry a write. */
  checkLive(): string | null;
  listAnnotations(filter?: { status?: CommentStatus | 'all' }): AnnotationOp[];
  getAnnotation(id: string): { op: AnnotationOp; replies: CommentOp[] } | null;
  watch(opts: { timeoutSeconds?: number; batchMs?: number }): Promise<WatchEvent[]>;
  // Awaited by the dispatch: a socket send returns at once, an RPC call to the
  // Durable Object does not, and both are legitimate ways to reach a room.
  acknowledge(id: string): Awaitable<boolean>;
  resolve(id: string, summary?: string): Awaitable<boolean>;
  dismiss(id: string, reason: string): Awaitable<boolean>;
  reply(id: string, text: string): Awaitable<boolean>;
  create(a: {
    text: string;
    x: number;
    y: number;
    priority?: CommentPriority;
    target?: TargetElement;
  }): Awaitable<{ id: string } | null>;
  suggestEdit(a: {
    text: string;
    suggestion: string;
    rects: SelectionRect[];
    comment?: string;
    priority?: CommentPriority;
    target?: TargetElement;
  }): Awaitable<{ id: string } | null>;
  /** Every op the room holds, for the reads that are not about annotations: steps, polls, votes. */
  listOps(): readonly DrawOp[];
  /** Replace the checklist. Null when the room refused the write. */
  setNextSteps(steps: StepRequest[]): Awaitable<{ ids: string[] } | null>;
  setStepDone(a: { id: string; done: boolean }): Awaitable<boolean>;
  ask(question: QuestionRequest): Awaitable<{ id: string } | null>;
}

/** Folds aliases: a thread from before handshake naming still says `claude-code`, not `claude`. */
const isMe = (id: string | null | undefined, agentId: string) => !!id && canonicalAgent(id) === canonicalAgent(agentId);

/**
 * What one arriving op means to this agent, given what the room already holds.
 *
 * Shared because both transports must agree: a reply that wakes the WebSocket
 * client has to wake the HTTP one too, or the same room behaves differently
 * depending on how the agent happened to connect.
 *
 * A reply is addressed to the agent when it names it, or when it lands on a
 * thread the agent already owns. Without the second rule the obvious gesture —
 * replying "yes, do that" under the agent's own comment — reaches nobody; with
 * it, two people talking under someone else's thread still does not.
 */
export function classifyOp({
  op,
  ops,
  agentId,
}: {
  op: DrawOp;
  ops: readonly DrawOp[];
  agentId: string;
}): WatchEvent | null {
  // Taken before any narrowing: `isRootAnnotation` is a type predicate, so testing
  // it first would leave the else branch typed as everything a reply is not.
  const reply = op.tool === 'comment' && op.parentId ? op : null;
  if (!reply) return isRootAnnotation(op) ? { kind: 'new', op } : null;
  if (isMe(reply.author, agentId)) return null;
  const parent = ops.find((o): o is AnnotationOp => isRootAnnotation(o) && o.id === reply.parentId);
  if (!parent) return null;
  const named = (reply.mentions ?? []).some((mention) => isMe(mention.id, agentId));
  const mine = [parent.author, parent.assignedAgent, parent.assignee].some((id) => isMe(id, agentId));
  return named || mine ? { kind: 'handoff', op: parent, reply } : null;
}

/**
 * What a message means to this agent, once `ops` already reflects it. A patch counts
 * only on the transition: a later patch to the same thread carries `assignee` forward
 * and would otherwise wake the agent again for work it already has.
 */
function classifyMessage({
  msg,
  before,
  ops,
  agentId,
}: {
  msg: ServerMsg;
  before: DrawOp | undefined;
  ops: readonly DrawOp[];
  agentId: string;
}): { event: WatchEvent; fromOwner: boolean } | null {
  // The stamp of what triggered the event, a reply or a patch included, never of the thread it
  // lands on. `=== true`: a room older than the stamp says nothing, which must not read as yes.
  if (msg.type === 'op') {
    const event = classifyOp({ op: msg.op, ops, agentId });
    return event && { event, fromOwner: msg.op.fromOwner === true };
  }
  if (msg.type !== 'update_op') return null;
  const assigned = (op: DrawOp | undefined) => !!op && 'assignee' in op && isMe(op.assignee, agentId);
  const now = ops.find((op) => op.id === msg.opId);
  return now && isRootAnnotation(now) && assigned(now) && !assigned(before)
    ? { event: { kind: 'handoff', op: now }, fromOwner: msg.fromOwner === true }
    : null;
}

/**
 * What every op an agent writes carries. `authorId` is stable across sessions, unlike
 * the peer id: without it the roster forgets the agent the moment it disconnects.
 */
function agentSignature(agentId: string) {
  return {
    color: agentColor(agentId),
    lineWidth: 2,
    author: agentId,
    authorId: agentId,
    assignedAgent: agentId,
  };
}

/** Built here so the HTTP room, the stdio room and the share API mint identical ops. */
export function agentQuestionOp({
  id,
  question,
  agentId,
}: {
  id: string;
  question: QuestionRequest;
  agentId: string;
}): QuestionOp {
  return { ...agentSignature(agentId), id, tool: 'question', ts: Date.now(), ...question };
}

function agentStepOps({
  newId,
  steps,
  agentId,
}: {
  newId: () => string;
  steps: StepRequest[];
  agentId: string;
}): StepOp[] {
  const ts = Date.now();
  return steps.map((step, order) => ({
    ...agentSignature(agentId),
    id: newId(),
    tool: 'step',
    text: step.text,
    order,
    ts,
    ...(step.annotationIds?.length ? { annotationIds: step.annotationIds } : {}),
  }));
}

/** A reply op under `parent`. Slack builds through this too, so a reply typed in a thread lands where an agent's would. */
export function replyOp({
  id,
  parent,
  ops,
  text,
  signature,
}: {
  id: string;
  parent: AnnotationOp;
  ops: readonly DrawOp[];
  text: string;
  signature: { color: string; ts: number; author: string; authorId?: string; assignedAgent?: string };
}): CommentOp {
  return {
    ...signature,
    id,
    tool: 'comment',
    num: nextCommentNum(ops),
    text,
    ...opAnchor(parent),
    lineWidth: parent.lineWidth,
    parentId: parent.id,
  };
}

/** How a room is reached. Everything else about working one lives in `RoomCore`. */
export interface RoomTransport {
  send(msg: ClientMsg): Awaitable<boolean>;
  /**
   * Resolve with what arrived, within `ms`. A transport that feeds `apply` as messages
   * land resolves with nothing on the same wake: `watch` reads events, not this list.
   */
  wait(ms: number): Promise<ServerMsg[]>;
  /** The Worker owns the fetch; see `RoomOps.readPage`. */
  readPage(url: string | null): Promise<PageReading | null>;
  /** Why the connection cannot carry a write, for a transport that can lose one. */
  checkLive?(): string | null;
}

/**
 * One agent's view of one room, with no transport in it: the state, every op the agent
 * writes, and what each arriving message means. `apply` is the single way state
 * changes, so a snapshot loaded over RPC and an `init` off a socket cannot diverge.
 */
export class RoomCore implements RoomOps {
  readonly roomId: string;
  readonly peerId: string;
  readonly readOnlyByChoice: boolean;
  private readonly agentId: string;
  private readonly transport: RoomTransport;
  private readonly newId: () => string;
  private ops: DrawOp[] = [];
  private meta: RoomMeta = { url: null, width: null, createdAt: null, expiresAt: null };
  /** Defaults true: `edit` is every link's default, and a room predating the field says nothing about it. */
  private canEdit = true;
  /** Held across watches, so what lands while no watch is parked still reaches the next one. */
  private events: WatchEvent[] = [];
  private watching = false;
  private readonly onEvent: ((event: WatchEvent) => void) | undefined;

  constructor({
    roomId,
    agentId,
    session,
    transport,
    newId,
    readOnlyByChoice = false,
    onEvent,
  }: {
    roomId: string;
    agentId: string;
    session: string;
    transport: RoomTransport;
    newId: () => string;
    /** `--readonly` / `?readonly=1`: it can only refuse writes, never permit one the room refuses. */
    readOnlyByChoice?: boolean;
    /**
     * Pushed instead of queued for `watch`: a channel that also queued would hand each event over
     * twice. Called only for events the room's owner sent; see `apply`.
     */
    onEvent?: (event: WatchEvent) => void;
  }) {
    this.onEvent = onEvent;
    this.readOnlyByChoice = readOnlyByChoice;
    this.roomId = roomId;
    this.agentId = agentId;
    this.peerId = agentPeerId({ agentId, session });
    this.transport = transport;
    this.newId = newId;
  }

  apply(msg: ServerMsg): void {
    const before = msg.type === 'update_op' ? this.ops.find((op) => op.id === msg.opId) : undefined;
    switch (msg.type) {
      case 'init':
        this.ops = parseOps(msg.ops);
        this.meta = {
          url: msg.url ?? null,
          width: msg.width ?? null,
          createdAt: msg.createdAt ?? null,
          expiresAt: msg.expiresAt ?? null,
          ...(msg.ops.length > this.ops.length ? { unreadableOps: msg.ops.length - this.ops.length } : {}),
        };
        if (msg.canEdit !== undefined) this.canEdit = msg.canEdit;
        return;
      case 'op':
        // The room echoes an agent's own write back to it over RPC.
        if (this.ops.some((op) => op.id === msg.op.id)) return;
        this.ops.push(msg.op);
        break;
      case 'update_op': {
        const merged = before && applyOpPatch({ op: before, patch: msg.patch });
        if (!merged) return;
        this.ops = this.ops.map((op) => (op === before ? merged : op));
        break;
      }
      case 'undo':
        this.ops = this.ops.filter((op) => op.id !== msg.opId);
        return;
      case 'clear':
        this.ops = [];
        return;
      case 'access':
        this.canEdit = msg.canEdit;
        return;
      // Latched here even though `init` carries it: this catches a flip that raced our own op.
      case 'error':
        if (msg.code === ROOM_ERROR_READ_ONLY) this.canEdit = false;
        return;
      default:
        return;
    }
    const found = classifyMessage({ msg, before, ops: this.ops, agentId: this.agentId });
    if (!found) return;
    if (!this.onEvent) this.events.push(found.event);
    // A push is acted on unasked, so only what the room stamped as its owner's is pushed.
    // The rest is neither pushed nor queued: it waits in `listAnnotations` for the owner to hand over.
    else if (found.fromOwner) this.onEvent(found.event);
  }

  /**
   * Replay what landed before this core existed. Unlike a live feed this includes the
   * agent's own writes from earlier requests, which are state, not new work.
   */
  catchUp(messages: ServerMsg[]): void {
    for (const msg of messages) {
      if (msg.type === 'op' && isMe(msg.op.author, this.agentId) && isAgentAuthored(msg.op)) this.ops.push(msg.op);
      else this.apply(msg);
    }
  }

  get viewOnly(): boolean {
    return !this.canEdit;
  }

  readPage(): Promise<PageReading | null> {
    return this.transport.readPage(this.meta.url);
  }

  getMeta(): RoomMeta {
    const brief = currentBrief(this.ops)?.text;
    return brief ? { ...this.meta, brief } : { ...this.meta };
  }

  checkLive(): string | null {
    return this.transport.checkLive?.() ?? null;
  }

  listOps(): readonly DrawOp[] {
    return this.ops;
  }

  /** Replies are excluded: they belong to their parent thread, and `getAnnotation` returns them. */
  listAnnotations(filter?: { status?: CommentStatus | 'all' }): AnnotationOp[] {
    const status = filter?.status ?? 'all';
    return this.ops.filter(
      (op): op is AnnotationOp => isRootAnnotation(op) && (status === 'all' || resolveOpStatus(op) === status),
    );
  }

  getAnnotation(id: string): { op: AnnotationOp; replies: CommentOp[] } | null {
    const op = this.ops.find((o): o is AnnotationOp => isRootAnnotation(o) && o.id === id);
    if (!op) return null;
    return { op, replies: this.ops.filter((o): o is CommentOp => o.tool === 'comment' && o.parentId === id) };
  }

  /**
   * Wait for work: answers `batchMs` after the last event, so a burst of comments is one
   * batch, or at the timeout with whatever gathered, possibly nothing.
   */
  async watch({
    timeoutSeconds = WATCH_DEFAULT_SECONDS,
    batchMs = WATCH_BATCH_MS,
  }: {
    timeoutSeconds?: number;
    batchMs?: number;
  } = {}): Promise<WatchEvent[]> {
    if (this.watching) throw new Error('watch is already in progress; only one watcher is supported at a time');
    this.watching = true;
    try {
      const deadline = Date.now() + timeoutSeconds * 1000;
      let flushAt = this.events.length ? Date.now() + batchMs : deadline;
      for (let left = Math.min(deadline, flushAt) - Date.now(); left > 0; ) {
        const seen = this.events.length;
        for (const msg of await this.transport.wait(left)) this.apply(msg);
        if (this.events.length > seen) flushAt = Date.now() + batchMs;
        left = Math.min(deadline, flushAt) - Date.now();
      }
      return this.events.splice(0);
    } finally {
      this.watching = false;
    }
  }

  acknowledge(id: string): Promise<boolean> {
    return this.update(id, { status: 'in_progress', assignedAgent: this.agentId });
  }

  async resolve(id: string, summary?: string): Promise<boolean> {
    if (summary) await this.reply(id, summary);
    return this.update(id, { status: 'resolved' });
  }

  dismiss(id: string, reason: string): Promise<boolean> {
    return this.update(id, { status: 'dismissed', dismissReason: reason, assignedAgent: this.agentId });
  }

  async reply(id: string, text: string): Promise<boolean> {
    const parent = this.ops.find((op): op is AnnotationOp => canReply(op) && op.id === id);
    if (!parent) return false;
    return this.commit(replyOp({ id: this.newId(), parent, ops: this.ops, text, signature: this.signature() }));
  }

  /** `target` is optional: without it the pin sits at a fixed document-px point; with it, it follows the element. */
  async create({
    text,
    x,
    y,
    priority,
    target,
  }: {
    text: string;
    x: number;
    y: number;
    priority?: CommentPriority;
    target?: TargetElement;
  }): Promise<{ id: string } | null> {
    const op: CommentOp = {
      ...this.signature(),
      id: this.newId(),
      tool: 'comment',
      num: nextCommentNum(this.ops),
      text,
      x,
      y,
      ...(priority ? { priority } : {}),
      ...(target ? { target } : {}),
    };
    return (await this.commit(op)) ? { id: op.id } : null;
  }

  /** A copy edit, the shape a human proposes through the selection tool. `SuggestInput` has already trimmed `suggestion`. */
  async suggestEdit({
    text,
    suggestion,
    rects,
    comment,
    priority,
    target,
  }: {
    text: string;
    suggestion: string;
    rects: SelectionRect[];
    comment?: string;
    priority?: CommentPriority;
    target?: TargetElement;
  }): Promise<{ id: string } | null> {
    const op: SelectionOp = {
      ...this.signature(),
      id: this.newId(),
      tool: 'selection',
      text,
      rects,
      suggestion,
      ...(comment ? { comment } : {}),
      ...(priority ? { priority } : {}),
      ...(target ? { target } : {}),
    };
    return (await this.commit(op)) ? { id: op.id } : null;
  }

  /** Old steps go out as `undo`, the same message a person deleting an op sends. */
  async setNextSteps(steps: StepRequest[]): Promise<{ ids: string[] } | null> {
    for (const op of this.ops.filter((o) => o.tool === 'step')) {
      if (!(await this.send({ type: 'undo', opId: op.id }))) return null;
      this.ops = this.ops.filter((o) => o !== op);
    }
    const ops = agentStepOps({ newId: this.newId, steps, agentId: this.agentId });
    for (const op of ops) if (!(await this.commit(op))) return null;
    return { ids: ops.map((op) => op.id) };
  }

  setStepDone({ id, done }: { id: string; done: boolean }): Promise<boolean> {
    return this.update(id, { done, doneBy: done ? this.agentId : null });
  }

  async ask(question: QuestionRequest): Promise<{ id: string } | null> {
    const op = agentQuestionOp({ id: this.newId(), question, agentId: this.agentId });
    return (await this.commit(op)) ? { id: op.id } : null;
  }

  private signature() {
    return { ...agentSignature(this.agentId), ts: Date.now() };
  }

  /**
   * One check for every write. On a view-only link the room discards the op and says
   * nothing a sender could wait on, so refusing here is what keeps a later read honest.
   */
  private async send(msg: ClientMsg): Promise<boolean> {
    return this.canEdit && !this.readOnlyByChoice && this.transport.send(msg);
  }

  /** Send before recording: an op the room discarded would make every later read lie about what the human sees. */
  private async commit(op: DrawOp): Promise<boolean> {
    if (!(await this.send({ type: 'op', op }))) return false;
    this.ops.push(op);
    return true;
  }

  private async update(opId: string, patch: Record<string, unknown>): Promise<boolean> {
    const op = this.ops.find((o) => o.id === opId);
    const merged = op && applyOpPatch({ op, patch });
    if (!merged) return false;
    if (!(await this.send({ type: 'update_op', opId, patch }))) return false;
    this.ops = this.ops.map((o) => (o === op ? merged : o));
    return true;
  }
}
