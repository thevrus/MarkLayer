import { isUploadId } from '@marklayer/brand/links';
import { z } from 'zod/mini';
import { MAX_PAGE_ERROR_TEXT, MAX_PAGE_ERRORS } from './relay';

export const pointSchema = z.object({ x: z.number(), y: z.number() });
export type Point = z.infer<typeof pointSchema>;

export const deviceModeSchema = z.enum(['desktop', 'tablet', 'mobile']);
export type DeviceMode = z.infer<typeof deviceModeSchema>;
export const DEVICE_MODES = deviceModeSchema.options;
/** What an op with no `device` was drawn on: the field arrived after desktop-only rooms did. */
export const DEFAULT_DEVICE: DeviceMode = 'desktop';

/**
 * Viewport (in CSS pixels) of the window/iframe the annotation was drawn on.
 * Used at render time to scale or reproject ops when the current viewport
 * differs from the one the user drew on (different screen size, device mode,
 * iframe width). Optional for backwards compat with pre-anchor ops.
 */
export const captureViewportSchema = z.object({ width: z.number(), height: z.number() });
export type CaptureViewport = z.infer<typeof captureViewportSchema>;

export const selectionRectSchema = z.object({
  x: z.number(),
  y: z.number(),
  width: z.number(),
  height: z.number(),
});
export type SelectionRect = z.infer<typeof selectionRectSchema>;

/**
 * The page text just before and after a selection, whitespace removed, so the exact
 * words can be found again after a reflow. Only re-anchoring reads it.
 */
export const textQuoteSchema = z.object({
  prefix: z.string().check(z.maxLength(64)),
  suffix: z.string().check(z.maxLength(64)),
});
export type TextQuote = z.infer<typeof textQuoteSchema>;

/**
 * Who wrote it. `author` is a display name, so it is only ever a snapshot of
 * what the person was called at the time; `authorId` is stable per browser, and
 * it is what lets a rename find the work it has to follow. Ops written before
 * `authorId` existed carry only the name.
 */
const authored = {
  author: z.optional(z.string()),
  authorId: z.optional(z.string()),
};

const baseOp = {
  id: z.string(),
  color: z.string(),
  lineWidth: z.number(),
  ...authored,
  /** Viewport size this annotation was drawn on */
  device: z.optional(deviceModeSchema),
  captureViewport: z.optional(captureViewportSchema),
  /**
   * Set by the room, never by a client: the op came over the signed-in owner's own
   * socket and nobody else has edited it since. Every other name on an op is
   * client-chosen, so this is the only one an agent may read as "the owner said so".
   */
  fromOwner: z.optional(z.boolean()),
};

/**
 * What an agent gets per picked element beyond the selector, mirroring Cursor's
 * Design Mode payload. Every field is optional so rooms written before they
 * existed still parse.
 */
export const elementDetailsSchema = z.object({
  id: z.optional(z.string()),
  classes: z.optional(z.array(z.string())),
  attributes: z.optional(z.record(z.string(), z.string())),
  /** Visible text, whitespace-collapsed and capped at 200 chars by the capturer. */
  visibleText: z.optional(z.string()),
  /** color, background-color, font-size, font-family, display, position (kebab-case keys). */
  styles: z.optional(z.record(z.string(), z.string())),
  component: z.optional(
    z.object({
      framework: z.enum(['React', 'Vue', 'Svelte']),
      /** Nearest component first. */
      chain: z.array(z.string()),
      source: z.optional(
        z.object({ fileName: z.string(), lineNumber: z.number(), columnNumber: z.optional(z.number()) }),
      ),
    }),
  ),
});
export type ElementDetails = z.infer<typeof elementDetailsSchema>;

/**
 * Element context attached to an annotation so an MCP-connected agent can locate
 * what was being referenced without round-tripping back to the page. `markdown`
 * is the same `formatForAI()` payload the Inspect tool uses, so all annotation
 * tools converge on a single agent-readable shape.
 */
export const targetElementSchema = z.object({
  ...elementDetailsSchema.shape,
  selector: z.string(),
  tag: z.string(),
  markdown: z.string(),
  rect: z.optional(selectionRectSchema),
  /**
   * Element-local offset from the target's top-left (in document px) to the
   * annotation's anchor point at capture time. Lets the renderer reproject the
   * annotation when the page reflows: `current_element_rect + offset`.
   * Both fields present together or both absent.
   */
  offsetX: z.optional(z.number()),
  offsetY: z.optional(z.number()),
  /**
   * Normalized text fingerprint (first ~50 chars of trimmed innerText) used
   * as a fallback resolver strategy when the primary selector no longer
   * matches a unique element — e.g. a class redesign churned the selector
   * but the visible label didn't change.
   */
  text: z.optional(z.string()),
});
export type TargetElement = z.infer<typeof targetElementSchema>;

export { FINGERPRINT_LEN, normalizeText, taskNote } from './text';

/**
 * Anchor for an annotation drawn on a document we render ourselves — a PDF, or
 * an image — as a fraction of the box of one of its pages. Such a document has
 * no stable element to bind to: pdf.js rebuilds the text layer's spans at every
 * zoom level, so both halves of `targetElement` — the selector and the
 * element-local offset — go stale. The page number plus a 0..1 fraction
 * survives all of it, and reprojects with a multiply. An image is simply a
 * one-page document. Absent on ops drawn over ordinary web pages.
 */
export const pageAnchorSchema = z.object({
  /** 1-based, matching how PDF pages are numbered everywhere a user sees them. */
  page: z.number(),
  x: z.number(),
  y: z.number(),
});

export type PageAnchor = z.infer<typeof pageAnchorSchema>;

/**
 * Mixed into every op that can be bound to a page element, so adding an
 * anchorable tool is one spread rather than a remembered line. Optional for
 * backwards compat with ops recorded before anchoring existed. `pdf` is the
 * same idea for a document we paginate ourselves, and the two are mutually
 * exclusive in practice. The key predates images being one of those documents
 * and is kept as it is: it is on every mark already stored on a PDF.
 */
const anchorable = {
  target: z.optional(targetElementSchema),
  pdf: z.optional(pageAnchorSchema),
  /** Seconds into an uploaded video, which is a one-page document that also has a when. */
  videoTime: z.optional(z.number().check(z.gte(0))),
};

export const freehandOpSchema = z.object({
  ...baseOp,
  ...anchorable,
  tool: z.enum(['pen', 'eraser', 'highlight']),
  points: z.array(pointSchema),
  compositeOperation: z.string(),
});
export type FreehandOp = z.infer<typeof freehandOpSchema>;

export const rectOpSchema = z.object({
  ...baseOp,
  ...anchorable,
  tool: z.literal('rectangle'),
  startX: z.number(),
  startY: z.number(),
  endX: z.number(),
  endY: z.number(),
});
export type RectOp = z.infer<typeof rectOpSchema>;

export const lineOpSchema = z.object({
  ...baseOp,
  ...anchorable,
  tool: z.literal('line'),
  arrow: z.optional(z.boolean()),
  startX: z.number(),
  startY: z.number(),
  endX: z.number(),
  endY: z.number(),
});
export type LineOp = z.infer<typeof lineOpSchema>;

export const circleOpSchema = z.object({
  ...baseOp,
  ...anchorable,
  tool: z.literal('circle'),
  centerX: z.number(),
  centerY: z.number(),
  radius: z.number(),
});
export type CircleOp = z.infer<typeof circleOpSchema>;

/**
 * `resolved` and `approved` are two halves of one handoff, not synonyms: whoever
 * did the work marks it resolved, and whoever asked for it confirms with approved.
 * Without the second value a review has no ending the requester owns — the person
 * who fixed the thing is also the person who declares it done.
 */
export const commentStatusSchema = z.enum(['open', 'in_progress', 'resolved', 'approved', 'dismissed']);
export type CommentStatus = z.infer<typeof commentStatusSchema>;

/** Every status plus `all`, for the surfaces that filter on one. */
export const STATUS_FILTERS = [...commentStatusSchema.options, 'all'] as const;

/**
 * Triage priority for any annotation that carries a comment (comment pins, area
 * notes, selection notes, element-inspector handoffs). Absent = no priority set.
 * Ordered low → urgent; the renderer maps each level to a color + signal icon.
 */
export const COMMENT_PRIORITIES = ['low', 'medium', 'high', 'urgent'] as const;
export const commentPrioritySchema = z.enum(COMMENT_PRIORITIES);
export type CommentPriority = z.infer<typeof commentPrioritySchema>;

/**
 * One uncaught error, rejection or `console.error` the page had logged when the comment was left.
 * Capped here, not only where it is captured: the Durable Object validates every op against this.
 */
export const pageErrorSchema = z.object({
  message: z.string().check(z.maxLength(MAX_PAGE_ERROR_TEXT)),
  source: z.optional(z.string().check(z.maxLength(MAX_PAGE_ERROR_TEXT))),
  line: z.optional(z.int()),
  at: z.number(),
});
export type PageError = z.infer<typeof pageErrorSchema>;

export const commentMetaSchema = z.object({
  url: z.optional(z.string()),
  viewport: z.optional(captureViewportSchema),
  browser: z.optional(z.string()),
  os: z.optional(z.string()),
  errors: z.optional(z.array(pageErrorSchema).check(z.maxLength(MAX_PAGE_ERRORS))),
});
export type CommentMeta = z.infer<typeof commentMetaSchema>;

/**
 * One person named inside a comment body. Both halves travel because they answer
 * different questions: `id` is the stable client id, so a mention still points at
 * the right person after a rename and can be matched against the reader's own id
 * to decide "this one is for you"; `name` is the snapshot the text was written
 * with, which is what lets a renderer find `@Name` in the prose and what shows
 * when that person is nowhere in the room. Same split as `author`/`authorId`.
 */
export const mentionSchema = z.object({ id: z.string(), name: z.string() });
export type Mention = z.infer<typeof mentionSchema>;

/** People named in this annotation's body. Absent = nobody was tagged. */
const mentioned = {
  mentions: z.optional(z.array(mentionSchema)),
};

/** One person's emoji on a thread entry. The emoji is the grapheme itself, not a shortcode, so a renderer never needs the table. */
export const reactionSchema = z.object({
  emoji: z.string().check(z.minLength(1), z.maxLength(16)),
  ...mentionSchema.shape,
});
export type Reaction = z.infer<typeof reactionSchema>;

/** Enough for a room, not a stadium: the whole list travels in every patch. */
export const MAX_REACTIONS = 200;

/** Emoji reactions on this annotation or reply. Absent = none. */
const reactable = {
  reactions: z.optional(z.array(reactionSchema).check(z.maxLength(MAX_REACTIONS))),
};

/**
 * Toggle `by`'s reaction with `emoji`: off if they already left that one, on
 * otherwise. Pure, so the same call runs in both apps and the result is what
 * ships in the `update_op` patch.
 */
export function toggleReaction({
  reactions = [],
  emoji,
  by,
}: {
  reactions?: Reaction[];
  emoji: string;
  by: Mention;
}): Reaction[] {
  const rest = reactions.filter((r) => !(r.emoji === emoji && r.id === by.id));
  return rest.length < reactions.length ? rest : [...reactions, { emoji, ...by }];
}

/** Reactions grouped per emoji, in first-seen order, for the pill row under a comment. */
export function groupReactions(reactions: Reaction[] | undefined): { emoji: string; by: Mention[] }[] {
  const groups = new Map<string, Mention[]>();
  for (const { emoji, id, name } of reactions ?? []) {
    const list = groups.get(emoji) ?? [];
    list.push({ id, name });
    groups.set(emoji, list);
  }
  return [...groups].map(([emoji, by]) => ({ emoji, by }));
}

/** A handful of screenshots makes the point; more than that belongs in a doc, not a reply. */
export const MAX_ATTACHMENTS = 4;

/**
 * Upload ids (see `isUploadId`/`uploadPath`) of images attached to a comment or reply.
 * Capped here, not only in the picker: this is what the Durable Object validates every op against.
 */
const attachable = {
  attachments: z.optional(z.array(z.string().check(z.refine(isUploadId))).check(z.maxLength(MAX_ATTACHMENTS))),
};

/** A run of comment text, either plain or one resolved `@mention`. */
export interface MentionSegment {
  text: string;
  mention?: Mention;
}

/**
 * Split a comment body into plain runs and `@mention` tokens.
 *
 * Driven by the op's own `mentions` list rather than by a regex over the text,
 * because display names contain spaces: `@Speedy Axolotl` is one tag, and no
 * pattern can tell that from `@Speedy` followed by a word. Candidates are tried
 * longest-first for the same reason. A mention whose name no longer appears in
 * the text (someone edited around it) simply renders as prose — it stays on the
 * op, so notification and filtering still see it.
 */
export function mentionSegments({ text, mentions }: { text: string; mentions?: Mention[] }): MentionSegment[] {
  if (!mentions?.length || !text.includes('@')) return [{ text }];
  // Names lower-cased once, longest first: this runs per keystroke in the
  // composer, so the comparison key is not rebuilt at every `@` position.
  const byLength = mentions
    .filter((mention) => mention.name)
    .map((mention) => ({ mention, lower: mention.name.toLowerCase() }))
    .sort((a, b) => b.lower.length - a.lower.length);
  const lower = text.toLowerCase();
  const segments: MentionSegment[] = [];
  let plainFrom = 0;
  let i = 0;

  while (i < text.length) {
    if (text[i] !== '@') {
      i += 1;
      continue;
    }
    const hit = byLength.find((candidate) => lower.startsWith(candidate.lower, i + 1))?.mention;
    if (!hit) {
      i += 1;
      continue;
    }
    if (i > plainFrom) segments.push({ text: text.slice(plainFrom, i) });
    const end = i + 1 + hit.name.length;
    segments.push({ text: text.slice(i, end), mention: hit });
    i = end;
    plainFrom = end;
  }

  if (plainFrom < text.length) segments.push({ text: text.slice(plainFrom) });
  return segments;
}

/** Triage state carried by every annotation that owns a comment thread. */
const triageable = {
  status: z.optional(commentStatusSchema),
  /** Nullable for the same reason as `assignee`: a cleared priority has to reach
   * peers as an explicit null, since a dropped key reads as "unchanged". */
  priority: z.optional(z.nullable(commentPrioritySchema)),
  /** Display name of the person the thread is assigned to. Nullable (not just
   * optional) so an unassign survives JSON serialization on the wire. */
  assignee: z.optional(z.nullable(z.string())),
  assignedAgent: z.optional(z.string()),
  dismissReason: z.optional(z.string()),
};

/**
 * `site` marks a comment about something every page shares (a header, a nav, a footer):
 * it also shows on the project's other pages of that origin, wherever its anchor resolves.
 * Absent = `page`, which is a value of its own so a patch back to it survives JSON.
 */
export const commentScopeSchema = z.enum(['page', 'site']);
export type CommentScope = z.infer<typeof commentScopeSchema>;

/**
 * The box a comment is about, when it was dragged out rather than clicked. The comment's own
 * point is the box's top-right corner, so the box follows wherever the pin goes. Document px.
 */
export const commentRegionSchema = z.object({
  width: z.number().check(z.gt(0)),
  height: z.number().check(z.gt(0)),
});
export type CommentRegion = z.infer<typeof commentRegionSchema>;

/** Where a comment sits: its point, and the region hanging off it. */
export type CommentSpot = Pick<CommentOp, 'x' | 'y' | 'region'>;

/** The box of a comment's region, or null for one placed by a click. */
export const commentRect = ({ x, y, region }: CommentSpot): SelectionRect | null =>
  region ? { x: x - region.width, y, width: region.width, height: region.height } : null;

/** The region's corner opposite the comment's point: the second of the two page anchors that place it on a document. */
export function regionEnd(spot: CommentSpot): Point | undefined {
  const box = commentRect(spot);
  return box ? { x: box.x, y: box.y + box.height } : undefined;
}

/** What a comment is about, so what it anchors to: the middle of its region, else its point. */
export function commentCenter(spot: CommentSpot): Point {
  const box = commentRect(spot);
  return box ? { x: box.x + box.width / 2, y: box.y + box.height / 2 } : { x: spot.x, y: spot.y };
}

/** One outline for a region live and in its screenshot, in CSS px. */
export const REGION_STROKE = { width: 2, dash: [12, 8] } as const;

export const commentOpSchema = z.object({
  ...baseOp,
  ...anchorable,
  ...triageable,
  ...mentioned,
  ...reactable,
  ...attachable,
  /**
   * Upload id of a recorded voice note. Its transcript is `text`, so an agent
   * reading the comment loses nothing by never opening this. A field of its own
   * rather than an `attachments` entry because an id carries no type, and the
   * thread has to know to draw a player and not a thumbnail.
   */
  voice: z.optional(z.string().check(z.refine(isUploadId))),
  /** Upload id of a recorded camera or screen clip. Its narration, if it had any, is transcribed into `text` like `voice`'s. */
  video: z.optional(z.string().check(z.refine(isUploadId))),
  tool: z.literal('comment'),
  num: z.number(),
  text: z.string(),
  x: z.number(),
  y: z.number(),
  ts: z.number(),
  resolved: z.optional(z.boolean()),
  parentId: z.optional(z.string()),
  meta: z.optional(commentMetaSchema),
  scope: z.optional(commentScopeSchema),
  region: z.optional(commentRegionSchema),
  /** The region's bottom-left corner beside `pdf`'s top-right, so on a document its size follows the page. */
  pdfEnd: z.optional(pageAnchorSchema),
});
export type CommentOp = z.infer<typeof commentOpSchema>;

export const textOpSchema = z.object({
  ...baseOp,
  ...anchorable,
  tool: z.literal('text'),
  text: z.string(),
  x: z.number(),
  y: z.number(),
  fontSize: z.number(),
});
export type TextOp = z.infer<typeof textOpSchema>;

export const selectionOpSchema = z.object({
  ...baseOp,
  ...anchorable,
  ...triageable,
  ...mentioned,
  ...reactable,
  tool: z.literal('selection'),
  text: z.string(),
  rects: z.array(selectionRectSchema),
  comment: z.optional(z.string()),
  /**
   * Proposed replacement for `text` — the annotation is a copy edit rather than a
   * note about one. Separate from `comment` so consumers can render and export it
   * as a diff an agent can apply, instead of parsing the intent out of prose.
   */
  suggestion: z.optional(z.string()),
  quote: z.optional(textQuoteSchema),
  ts: z.number(),
});
export type SelectionOp = z.infer<typeof selectionOpSchema>;

/**
 * Reduce a suggestion input to what belongs on the op: `undefined` unless it
 * actually differs from the text it replaces, so no reader ever has to render a
 * diff with identical sides. An empty field reads as "no edit proposed" rather
 * than "replace this with nothing" — deleting copy is what the comment is for.
 */
export function normalizeSuggestion({
  text,
  suggestion,
}: {
  text: string;
  suggestion: string | null | undefined;
}): string | undefined {
  const trimmed = suggestion?.trim();
  if (!trimmed || trimmed === text.trim()) return undefined;
  return trimmed;
}

/** Rectangular region annotation with optional comment — "this whole section feels off." */
export const areaOpSchema = z.object({
  ...baseOp,
  ...anchorable,
  ...triageable,
  ...mentioned,
  ...reactable,
  ...attachable,
  tool: z.literal('area'),
  startX: z.number(),
  startY: z.number(),
  endX: z.number(),
  endY: z.number(),
  comment: z.optional(z.string()),
  ts: z.number(),
});
export type AreaOp = z.infer<typeof areaOpSchema>;

/**
 * An opaque box over page content the room must not see: customer data in a
 * screenshot, a token on screen. Drawn and anchored like an area but owns no
 * thread, and every image the product captures paints it in (`paintRedactions`).
 * Its own tool, not a flag on `area`: a client that predates it drops the op
 * rather than drawing a translucent area. Which also means a client that old
 * neither shows it nor paints it into its own shots.
 *
 * Annotations made on or around it after it exists store no page content
 * (`scrubUnderRedactions`); ones captured before it was drawn are not rewritten,
 * and agent-created ones (built server-side) are not scrubbed: MarkLayer captured
 * no page content for them in the first place.
 */
export const redactOpSchema = z.object({
  ...baseOp,
  ...anchorable,
  tool: z.literal('redact'),
  /** The bottom-right corner's page anchor beside `pdf`'s top-left, so a document box is placed by both. */
  pdfEnd: z.optional(pageAnchorSchema),
  startX: z.number(),
  startY: z.number(),
  endX: z.number(),
  endY: z.number(),
  ts: z.number(),
});
export type RedactOp = z.infer<typeof redactOpSchema>;

/**
 * The element anchor a redaction-covered op may store: only what positions it. The
 * text, markup and attributes a capture records are the very content being hidden.
 */
export function redactTarget(t: TargetElement | undefined): TargetElement | undefined {
  if (!t) return undefined;
  return { selector: t.selector, tag: t.tag, markdown: '', rect: t.rect, offsetX: t.offsetX, offsetY: t.offsetY };
}

/** A redaction's stored box, in the document px of the layout it was drawn on. */
export const storedRedactionBox = (r: RedactOp): SelectionRect => ({
  x: Math.min(r.startX, r.endX),
  y: Math.min(r.startY, r.endY),
  width: Math.abs(r.endX - r.startX),
  height: Math.abs(r.endY - r.startY),
});

/** One fill for every surface that paints a redaction, live or captured, so none can drift translucent. */
export const REDACT_FILL = '#111111';

export const MAX_STYLE_EDITS = 40;
export const MAX_STYLE_PROPERTY = 64;
export const MAX_STYLE_VALUE = 200;

/** One CSS property the reviewer changed live on the element: computed value before, what they typed after. */
export const styleEditSchema = z.object({
  property: z.string().check(z.minLength(1), z.maxLength(MAX_STYLE_PROPERTY)),
  from: z.string().check(z.maxLength(MAX_STYLE_VALUE)),
  to: z.string().check(z.maxLength(MAX_STYLE_VALUE)),
});
export type StyleEdit = z.infer<typeof styleEditSchema>;

/**
 * Element-inspector handoff. Captures the selector, the element rect, and the full
 * markdown snapshot at the moment of inspection so an MCP-connected agent has
 * everything it needs to act without rehydrating the page.
 */
export const inspectOpSchema = z.object({
  ...baseOp,
  ...triageable,
  ...mentioned,
  ...reactable,
  tool: z.literal('inspect'),
  selector: z.string(),
  tag: z.string(),
  comment: z.optional(z.string()),
  markdown: z.string(),
  rect: selectionRectSchema,
  /** Optional forever: rooms written before CSS editing existed carry no such key. */
  styleEdits: z.optional(z.array(styleEditSchema).check(z.maxLength(MAX_STYLE_EDITS))),
  /** Nested, not spread like `targetElementSchema` does: its `id` is the element's and would collide with the op's. */
  details: z.optional(elementDetailsSchema),
  ts: z.number(),
});
export type InspectOp = z.infer<typeof inspectOpSchema>;

/**
 * Figma-style ruler guide — a viewport-wide horizontal or vertical line stored
 * in document coords. Lives in the op stream so it persists with the rest of
 * the annotation (localStorage draft, D1, peer broadcast). `color`/`lineWidth`
 * come from baseOp but the renderer ignores them — guides have a fixed style.
 */
export const guideOpSchema = z.object({
  ...baseOp,
  tool: z.literal('guide'),
  orientation: z.enum(['horizontal', 'vertical']),
  position: z.number(),
});
export type GuideOp = z.infer<typeof guideOpSchema>;

/**
 * The room's intro video: a recorded walkthrough pinned above the thread list,
 * so a reviewer hears the ask before reading the page. Every intro op is one
 * version and the newest is the one shown; re-recording appends, it never edits.
 * Placed nowhere on the page, so it carries no coordinates and no anchor.
 */
export const introOpSchema = z.object({
  ...baseOp,
  tool: z.literal('intro'),
  video: z.string().check(z.refine(isUploadId)),
  title: z.optional(z.string().check(z.maxLength(120))),
  ts: z.number(),
});
export type IntroOp = z.infer<typeof introOpSchema>;

/** Room brief cap: a note for reviewers, not a spec. Enforced by the Durable Object like every op bound. */
export const MAX_BRIEF_TEXT = 2000;

/**
 * The room's brief for reviewers: what to check, links, who reviews what. Like
 * the intro it is placed nowhere; every edit appends a version and the newest
 * wins, so an empty `text` is how it is cleared.
 */
export const briefOpSchema = z.object({
  ...baseOp,
  tool: z.literal('brief'),
  text: z.string().check(z.maxLength(MAX_BRIEF_TEXT)),
  ts: z.number(),
});
export type BriefOp = z.infer<typeof briefOpSchema>;

/** The brief in force: the last one in append order, or null when there is none or it was cleared. */
export function currentBrief(ops: readonly DrawOp[]): BriefOp | null {
  for (let i = ops.length - 1; i >= 0; i--) {
    const op = ops[i];
    if (op?.tool === 'brief') return op.text.trim() ? op : null;
  }
  return null;
}
/** Bounds on a poll. Validated by the Durable Object, so a crafted op cannot carry a 500-option ballot. */
export const MIN_QUESTION_OPTIONS = 2;
export const MAX_QUESTION_OPTIONS = 6;
export const MAX_QUESTION_TEXT = 300;
export const MAX_STEP_TEXT = 300;
export const MAX_NEXT_STEPS = 20;

/** Stamped by an agent on its own work, so `isAgentAuthored` answers for a poll or a step as it does for a comment. */
const agentStamped = { assignedAgent: z.optional(z.string()) };

/**
 * A structured question put to the room — a poll. Like guides it has no place on
 * the page: `color`/`lineWidth` come from baseOp and nothing draws with them.
 */
export const questionOpSchema = z.object({
  ...baseOp,
  tool: z.literal('question'),
  prompt: z.string().check(z.minLength(1), z.maxLength(MAX_QUESTION_TEXT)),
  options: z
    .array(z.string().check(z.minLength(1), z.maxLength(MAX_QUESTION_TEXT)))
    .check(z.minLength(MIN_QUESTION_OPTIONS), z.maxLength(MAX_QUESTION_OPTIONS)),
  ts: z.number(),
  ...agentStamped,
});
export type QuestionOp = z.infer<typeof questionOpSchema>;

/**
 * One ballot, an op of its own rather than a map on the question: two people
 * voting at once would each patch the whole map and the later patch would erase
 * the earlier vote. `voter` is the stable client id; the latest ballot per voter counts.
 */
export const voteOpSchema = z.object({
  ...baseOp,
  tool: z.literal('vote'),
  questionId: z.string(),
  option: z.int().check(z.gte(0), z.lt(MAX_QUESTION_OPTIONS)),
  voter: z.string().check(z.minLength(1)),
  ts: z.number(),
});
export type VoteOp = z.infer<typeof voteOpSchema>;

/**
 * One item of the agent's next-steps checklist, one op per step so ticking one
 * off is a patch to that step alone. `annotationIds` are the threads it answers.
 */
export const stepOpSchema = z.object({
  ...baseOp,
  tool: z.literal('step'),
  text: z.string().check(z.minLength(1), z.maxLength(MAX_STEP_TEXT)),
  order: z.int(),
  annotationIds: z.optional(z.array(z.string()).check(z.maxLength(MAX_NEXT_STEPS))),
  done: z.optional(z.boolean()),
  /** Display name of whoever ticked it, agent or person. */
  doneBy: z.optional(z.nullable(z.string())),
  ts: z.number(),
  ...agentStamped,
});
export type StepOp = z.infer<typeof stepOpSchema>;

export const drawOpSchema = z.discriminatedUnion('tool', [
  freehandOpSchema,
  rectOpSchema,
  lineOpSchema,
  circleOpSchema,
  commentOpSchema,
  textOpSchema,
  selectionOpSchema,
  areaOpSchema,
  redactOpSchema,
  inspectOpSchema,
  guideOpSchema,
  introOpSchema,
  briefOpSchema,
  questionOpSchema,
  voteOpSchema,
  stepOpSchema,
]);
export type DrawOp = z.infer<typeof drawOpSchema>;

type OpTool = DrawOp['tool'];

/** Each op family is one list: its type and its predicate both derive from it, so neither can miss a tool. */
const isIn = (tools: readonly OpTool[], tool: OpTool): boolean => tools.includes(tool);

/** Ops that are room state rather than marks: nothing is drawn for them and they never move. */
const REVIEW_TOOLS = ['question', 'vote', 'step'] as const satisfies readonly OpTool[];
export type ReviewOp = Extract<DrawOp, { tool: (typeof REVIEW_TOOLS)[number] }>;
export const isReviewOp = (op: DrawOp): op is ReviewOp => isIn(REVIEW_TOOLS, op.tool);

export interface Ballot {
  option: number;
  name: string | null;
  /** The vote op a revote patches. */
  opId: string;
}

export interface QuestionTally {
  question: QuestionOp;
  /** Per option, in the question's order. */
  counts: number[];
  total: number;
  /** Each voter's current ballot, keyed by `voter`. */
  ballots: Map<string, Ballot>;
}

/**
 * Count a poll. The latest ballot per voter wins, so a revote moves a vote
 * rather than adding one; a ballot for an option the question does not have is
 * ignored. Shared because the viewer and both agent transports must agree.
 */
export function tallyQuestion({ question, ops }: { question: QuestionOp; ops: readonly DrawOp[] }): QuestionTally {
  const latest = new Map<string, VoteOp>();
  for (const op of ops) {
    if (op.tool !== 'vote' || op.questionId !== question.id) continue;
    if (op.option >= question.options.length) continue;
    const seen = latest.get(op.voter);
    if (!seen || op.ts >= seen.ts) latest.set(op.voter, op);
  }
  const counts = question.options.map(() => 0);
  const ballots = new Map<string, Ballot>();
  for (const [voter, vote] of latest) {
    counts[vote.option] = (counts[vote.option] ?? 0) + 1;
    ballots.set(voter, { option: vote.option, name: vote.author ?? null, opId: vote.id });
  }
  return { question, counts, total: latest.size, ballots };
}

/** The checklist in the order the agent wrote it. */
export const orderedSteps = (ops: readonly DrawOp[]): StepOp[] =>
  ops.filter((op): op is StepOp => op.tool === 'step').sort((a, b) => a.order - b.order);

/**
 * Ops that bind to a page element (comment/selection/area/redact — reprojected whole)
 * vs. canvas marks (pen/line/circle/etc.) that stay in document coordinates
 * because anchoring just their origin would tear the shape off its own
 * geometry on reflow — a stroke is a gesture, not a region. Checked on `tool`
 * rather than `'target' in op` since `target` is optional and a freshly drawn
 * op has no such key yet.
 */
const ANCHORABLE_TOOLS = ['comment', 'selection', 'area', 'redact'] as const satisfies readonly OpTool[];
export type AnchorableOp = Extract<DrawOp, { tool: (typeof ANCHORABLE_TOOLS)[number] }>;
export const isAnchorableOp = (op: DrawOp): op is AnchorableOp => isIn(ANCHORABLE_TOOLS, op.tool);

export const opsArraySchema = z.array(drawOpSchema);

/**
 * Stored ops, read per op rather than all-or-nothing: one op from a newer client
 * (a tool this build has never seen) must not blank the whole room. Writes stay
 * strict through `opsArraySchema`.
 */
export const parseOps = (raw: unknown): DrawOp[] =>
  Array.isArray(raw)
    ? raw.flatMap((o) => {
        const parsed = drawOpSchema.safeParse(o);
        return parsed.success ? [parsed.data] : [];
      })
    : [];

/**
 * `op` shifted by a viewport delta, or null for the ops that cannot meaningfully
 * be moved as a copy: a comment owns a thread, a selection owns a text range, an
 * inspect owns an element handoff, a guide owns an axis, and an eraser stroke is a
 * subtraction from the strokes beneath it.
 *
 * Which fields of an op are coordinates is op-schema knowledge, so it lives here
 * rather than in a host — the `never` guard then makes a new tool declare how it
 * translates instead of compiling and silently not moving.
 * The caller owns identity: it supplies the new `id` and decides what happens to
 * `target` (a re-resolved element anchor would snap the copy back and eat the delta).
 */
export function translateOp({ op, dx, dy }: { op: DrawOp; dx: number; dy: number }): DrawOp | null {
  const shiftBox = (o: { startX: number; startY: number; endX: number; endY: number }) => ({
    startX: o.startX + dx,
    startY: o.startY + dy,
    endX: o.endX + dx,
    endY: o.endY + dy,
  });
  switch (op.tool) {
    case 'pen':
    case 'highlight':
      return { ...op, points: op.points.map((pt) => ({ x: pt.x + dx, y: pt.y + dy })) };
    case 'rectangle':
    case 'line':
    case 'area':
    case 'redact':
      return { ...op, ...shiftBox(op) };
    case 'circle':
      return { ...op, centerX: op.centerX + dx, centerY: op.centerY + dy };
    case 'text':
      return { ...op, x: op.x + dx, y: op.y + dy };
    case 'eraser':
    case 'comment':
    case 'selection':
    case 'inspect':
    case 'guide':
    case 'intro':
    case 'brief':
    case 'question':
    case 'vote':
    case 'step':
      return null;
    default: {
      const _exhaustive: never = op;
      return _exhaustive;
    }
  }
}

/**
 * The ops that own a comment thread, and so carry triage state. A list rather than a
 * union so a surface enumerating annotation kinds derives from it and a new kind
 * reaches every one of them, or fails to compile.
 */
export const ANNOTATION_TOOLS = ['comment', 'selection', 'inspect', 'area'] as const satisfies readonly OpTool[];
export type AnnotationOp = Extract<DrawOp, { tool: (typeof ANNOTATION_TOOLS)[number] }>;

/** True for a reply too: a reply is a comment op. `isRootAnnotation` is the one that means a thread. */
export function isAnnotationOp(op: DrawOp): op is AnnotationOp {
  return isIn(ANNOTATION_TOOLS, op.tool);
}

/** An annotation in its own right. Replies belong to their parent's thread, so they are not themselves one. */
export const isRootAnnotation = (op: DrawOp): op is AnnotationOp =>
  isAnnotationOp(op) && !(op.tool === 'comment' && !!op.parentId);

/** A pin dropped on bare page binds to <body>, which every page has: that is no shared element. */
const BARE_PAGE = new Set(['body', 'html']);

/** Only a thread bound to an element can follow it to another page; a point on a PDF or a bare coordinate cannot. */
export const canBeSiteWide = (op: DrawOp): op is CommentOp =>
  op.tool === 'comment' && !op.parentId && !!op.target?.selector && !BARE_PAGE.has(op.target.selector);

/** A thread marked as being about the whole site. A reply never is: it follows its parent. */
export const isSiteWide = (op: DrawOp): op is CommentOp => canBeSiteWide(op) && op.scope === 'site';

/** Every annotation kind owns a thread, since replies are indexed by `parentId` whatever the parent is. A reply does not. */
export const canReply = isRootAnnotation;

/** Replies are numbered off the root comments only, or one would take a number a real comment already shows. */
export const nextCommentNum = (ops: readonly DrawOp[]): number =>
  ops.filter((op) => op.tool === 'comment' && !op.parentId).length + 1;

/** The room as threads: root annotations in op order, and each one's replies keyed by parent id. */
export function indexOps(ops: readonly DrawOp[]): { roots: AnnotationOp[]; replies: Map<string, CommentOp[]> } {
  const roots: AnnotationOp[] = [];
  const replies = new Map<string, CommentOp[]>();
  for (const op of ops) {
    if (op.tool === 'comment' && op.parentId) {
      const thread = replies.get(op.parentId);
      if (thread) thread.push(op);
      else replies.set(op.parentId, [op]);
    } else if (isRootAnnotation(op)) roots.push(op);
  }
  return { roots, replies };
}

/**
 * Where this annotation sits: its top-left in document px.
 *
 * Distinct from the element anchor in `target`, which re-resolves against layout.
 * This is the human answer — where the panel scrolls to, where the board sorts
 * by, where a reply pin lands.
 *
 * Here rather than in a host because four surfaces ask it — the panel, the
 * board, the detail view and the MCP server — and each deriving it separately is
 * how they came to disagree: an area dragged right-to-left has `endX < startX`,
 * so the raw `startX` is its *right* edge, not its anchor.
 */
export function opAnchor(op: AnnotationOp): Point {
  switch (op.tool) {
    case 'comment':
      return { x: op.x, y: op.y };
    case 'selection': {
      const first = op.rects[0];
      return { x: first?.x ?? 0, y: first?.y ?? 0 };
    }
    case 'area':
      return { x: Math.min(op.startX, op.endX), y: Math.min(op.startY, op.endY) };
    case 'inspect':
      return { x: op.rect.x, y: op.rect.y };
    default: {
      const _exhaustive: never = op;
      return _exhaustive;
    }
  }
}

/**
 * Collapse the legacy `resolved` boolean (comments only, written before `status`
 * existed) and an unset `status` into the canonical value. Panels, pins and the
 * MCP listers all filter on this, so it has to be one definition or the surfaces
 * disagree about what is resolved.
 */
export function resolveOpStatus(op: AnnotationOp): CommentStatus {
  if (op.tool === 'comment') return op.status || (op.resolved ? 'resolved' : 'open');
  return op.status || 'open';
}

/**
 * Both endings of a thread. `approved` is `resolved` one step further on, so
 * every surface that dims, strikes through or drops an unread-reply count wants
 * both — and each one deciding that for itself is how the extension pin and the
 * web pin came to disagree about an approved comment.
 */
export function isSettled(status: CommentStatus): boolean {
  return status === 'resolved' || status === 'approved';
}

/**
 * Nothing left to do on this thread, whichever way it ended. Wider than `isSettled`:
 * dismissed is no fix at all, so it stays out of `resolved` and the agent counts, but
 * to a person it is as finished as the others: dimmed, and offered Reopen, never Resolve.
 */
export function isClosed(status: CommentStatus): boolean {
  return isSettled(status) || status === 'dismissed';
}

/** The moment of the video an op was left on, or undefined on anything that does not play. */
export const opVideoTime = (op: DrawOp): number | undefined => ('videoTime' in op ? op.videoTime : undefined);

/** Threads still waiting on someone. Replies are not threads, and a closed one is finished. */
export function countOpen(ops: readonly DrawOp[]): number {
  let open = 0;
  for (const op of ops) {
    if (!isRootAnnotation(op) || isClosed(resolveOpStatus(op))) continue;
    open++;
  }
  return open;
}

/**
 * Merge a wire patch into an op and re-validate the result, returning null if the
 * patch would produce something that is no longer a valid op.
 *
 * `update_op` carries an unconstrained `Record<string, unknown>` — the envelope is
 * validated but the patch body cannot be, since it is a partial of a discriminated
 * union. Re-parsing the merged op is what keeps a malformed patch from being
 * broadcast to peers and flushed to storage.
 */
export function applyOpPatch({ op, patch }: { op: unknown; patch: object }): DrawOp | null {
  if (typeof op !== 'object' || op === null) return null;
  const merged = drawOpSchema.safeParse({ ...op, ...patch });
  return merged.success ? merged.data : null;
}

/**
 * `op` with the room's verdict in place of whatever stamp it arrived with. Not typed
 * to an op: a stored op this build cannot parse must lose a forged stamp too.
 */
export function stampOp<T>({ op, fromOwner }: { op: T; fromOwner: boolean }): T {
  if (typeof op !== 'object' || op === null) return op;
  const bare = { ...op };
  Reflect.deleteProperty(bare, 'fromOwner');
  return fromOwner ? { ...bare, fromOwner: true } : bare;
}

/**
 * The patch keys anyone may set on the owner's op without costing it its stamp:
 * triage, which carries no instruction. Anything else, a key added later included,
 * makes the op no longer the owner's words.
 */
const STAMP_SAFE_PATCH_KEYS: ReadonlySet<string> = new Set(['status', 'assignedAgent', 'assignee', 'done', 'doneBy']);

export const patchKeepsOwnerStamp = (patch: object): boolean =>
  Object.keys(patch).every((key) => STAMP_SAFE_PATCH_KEYS.has(key));

const overlaps = (a: SelectionRect, b: SelectionRect) =>
  a.x <= b.x + b.width && b.x <= a.x + a.width && a.y <= b.y + b.height && b.y <= a.y + a.height;

/** Where on the page an op reads its content from, in document px. */
function contentRects(op: DrawOp): SelectionRect[] {
  const rects: SelectionRect[] = [];
  if ('target' in op && op.target?.rect) rects.push(op.target.rect);
  switch (op.tool) {
    case 'comment':
      rects.push(commentRect(op) ?? { x: op.x, y: op.y, width: 0, height: 0 });
      break;
    case 'area':
      rects.push({
        x: Math.min(op.startX, op.endX),
        y: Math.min(op.startY, op.endY),
        width: Math.abs(op.endX - op.startX),
        height: Math.abs(op.endY - op.startY),
      });
      break;
    case 'selection':
      rects.push(...op.rects);
      break;
    case 'inspect':
      rects.push(op.rect);
      break;
  }
  return rects;
}

/**
 * `op` with the page content it captured dropped when any of it sits under a
 * redaction: the anchor keeps only its position, an inspect loses its snapshot and
 * a selection its quoted text. `boxes` should hold each redaction both where it was
 * stored and where it sits now: a box that followed its element through a reflow, or
 * one drawn on another layout, overlaps the new op only at its live place.
 */
export function scrubUnderRedactions({ op, boxes }: { op: DrawOp; boxes: readonly SelectionRect[] }): DrawOp {
  if (op.tool === 'redact' || !boxes.length) return op;
  if (!contentRects(op).some((a) => boxes.some((b) => overlaps(a, b)))) return op;
  const scrubbed = 'target' in op && op.target ? { ...op, target: redactTarget(op.target) } : op;
  if (scrubbed.tool === 'inspect') return { ...scrubbed, markdown: '', details: undefined };
  if (scrubbed.tool === 'selection') return { ...scrubbed, text: '' };
  return scrubbed;
}
