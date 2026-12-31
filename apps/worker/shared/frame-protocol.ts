import { pageAnchorSchema, selectionRectSchema, targetElementSchema, textQuoteSchema } from '@marklayer/types/ops';
import { z } from 'zod/mini';
import { AGENT_COMMAND, DOC_COMMAND, FRAME_MESSAGE, PARENT_MESSAGE } from './frame-names';
import { FIREWALL_IDS, PROXY_ERROR_LABELS } from './proxy-errors';

/**
 * What crosses between a proxied page and the app that frames it. The proxy's injected
 * scripts interpolate these names and the viewer, Compare and DeviceOverview parse through
 * this module, so neither side holds its own copy of a string.
 */
export { AGENT_COMMAND, DOC_COMMAND, FRAME_MESSAGE, PARENT_MESSAGE };

/** `document.documentElement.dataset[MARKLAYER_MARKER]`, stamped into the HTML, so present before paint. */
export const MARKLAYER_MARKER = 'marklayer';
export const MARKLAYER_MARKER_VALUE = '1';

/** The same marker on the frame's window, which outlives a page replacing its own <html> element. */
export const MARKLAYER_WINDOW_MARKER = '__marklayer';

export const hasFrameMarker = (
  doc:
    | { documentElement?: { dataset: Record<string, string | undefined> } | null; defaultView?: object | null }
    | null
    | undefined,
): boolean =>
  doc?.documentElement?.dataset[MARKLAYER_MARKER] === MARKLAYER_MARKER_VALUE ||
  (doc?.defaultView != null && Reflect.get(doc.defaultView, MARKLAYER_WINDOW_MARKER) === MARKLAYER_MARKER_VALUE);

export const FRAME_SANDBOX = 'allow-scripts allow-same-origin allow-popups allow-forms';
/** DeviceOverview's previews are looked at, never submitted to or opened from. */
export const FRAME_SANDBOX_PREVIEW = 'allow-scripts allow-same-origin';

const keySchema = z.object({
  type: z.literal(FRAME_MESSAGE.key),
  phase: z.enum(['keydown', 'keyup']),
  key: z.string(),
  code: z.string(),
  metaKey: z.boolean(),
  ctrlKey: z.boolean(),
  shiftKey: z.boolean(),
  altKey: z.boolean(),
  /** The key was aimed at a field in the page, so host shortcuts stay quiet. */
  editable: z.boolean(),
});

/** The fields re-anchoring reads (`AnchorTarget`): all of a target the frame agent is sent. */
export const anchorTargetSchema = z.object({
  selector: z.string(),
  tag: z.string(),
  rect: z.optional(selectionRectSchema),
  offsetX: z.optional(z.number()),
  offsetY: z.optional(z.number()),
  text: z.optional(z.string()),
});

/** One point the agent keeps resolved against the page: an op's anchor, or one corner of it. */
export const anchorJobSchema = z.object({
  id: z.string(),
  target: z.optional(anchorTargetSchema),
  pdf: z.optional(pageAnchorSchema),
  docX: z.number(),
  docY: z.number(),
  /** A selection's words and their context, to measure them again rather than scale stored boxes. */
  quote: z.optional(z.object({ exact: z.string(), context: textQuoteSchema })),
});
export type AnchorJob = z.infer<typeof anchorJobSchema>;

/** `AnchorDelta` for one job, in the page's document px: where its point is now and how far it moved. */
export const anchorResultSchema = z.object({
  id: z.string(),
  x: z.number(),
  y: z.number(),
  dx: z.number(),
  dy: z.number(),
  scaleX: z.number(),
  scaleY: z.number(),
  strategy: z.nullable(z.enum(['primary', 'text', 'page'])),
  /** The page has loaded without the element this was bound to. */
  lost: z.optional(z.boolean()),
  /** The element is there but not rendered, so the point is the stored one. */
  hidden: z.optional(z.boolean()),
  /** The quote's line boxes now, in doc px, when its words were found. */
  rects: z.optional(z.array(selectionRectSchema)),
});
export type AnchorResult = z.infer<typeof anchorResultSchema>;

/** Anchors staying put on screen as the page scrolls, and the scroll their positions were read at: a newer one flickers. */
export const heldAnchorsSchema = z.object({ ids: z.array(z.string()), scrollY: z.number() });
export type HeldAnchors = z.infer<typeof heldAnchorsSchema>;

/** Where one page of a paginated document sits, in the frame's document px. */
export const pageSpanSchema = z.object({ top: z.number(), width: z.number(), height: z.number() });
export type PageSpan = z.infer<typeof pageSpanSchema>;

/** The framed page's own viewport: `clientWidth` stops short of a scrollbar, `width` does not. */
export const frameViewportSchema = z.object({ width: z.number(), height: z.number(), clientWidth: z.number() });
export type FrameViewport = z.infer<typeof frameViewportSchema>;

/** An uploaded video's player: where it is, and what its controls should show. */
export const videoStateSchema = z.object({
  doc: z.string(),
  duration: z.number(),
  time: z.number(),
  paused: z.boolean(),
  muted: z.boolean(),
  /** Playback speed, 1 being normal. */
  rate: z.number(),
});
export type VideoState = z.infer<typeof videoStateSchema>;

const headingLevelSchema = z.int().check(z.gte(1), z.lte(9));
/** For the private list only: a file name never goes into the comment. */
const fileNameSchema = z.optional(z.string().check(z.maxLength(80)));
const hexSchema = z.string().check(z.regex(/^#[0-9a-f]{6}$/));

/**
 * One thing "Check this page" found. Numbers and colours, not sentences: the page could put any words
 * it liked in this message, so the viewer writes the comment itself (`findingText`).
 */
export const pageFindingSchema = z.object({
  issue: z.discriminatedUnion('rule', [
    z.object({ rule: z.literal('image'), file: fileNameSchema }),
    z.object({ rule: z.literal('alt'), file: fileNameSchema }),
    z.object({
      rule: z.literal('contrast'),
      ratio: z.number(),
      needed: z.number(),
      fg: hexSchema,
      bg: hexSchema,
      /** Elements on the page set in these same two colours, this one included. */
      count: z.int(),
    }),
    z.object({ rule: z.literal('heading'), level: headingLevelSchema, above: headingLevelSchema }),
  ]),
  target: targetElementSchema,
  /** The element's top left, in document px. */
  x: z.number(),
  y: z.number(),
});
export type PageFinding = z.infer<typeof pageFindingSchema>;

/** What a page check answers with. */
const pageCheckSchema = z.object({
  findings: z.array(pageFindingSchema),
  /** Everything found, `findings` being capped per rule. */
  total: z.int(),
  /** Time ran out before the end of the page. */
  partial: z.boolean(),
  /** Nothing on the page to check, so finding nothing says nothing about it. Defaulted: a page framed before a deploy still answers without it. */
  blank: z._default(z.boolean(), false),
});
export type PageCheck = z.infer<typeof pageCheckSchema>;

export const frameMessageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal(FRAME_MESSAGE.navigate), url: z.string() }),
  z.object({
    type: z.literal(FRAME_MESSAGE.blocked),
    reason: z.enum(['firewall', 'http']),
    status: z.number(),
    via: z.enum(['direct', 'relay']),
    ip: z.nullable(z.string()),
    firewall: z.nullable(z.enum(FIREWALL_IDS)),
  }),
  // Items stay unknown: `ingestPageErrors` validates each one, since the page controls them.
  z.object({ type: z.literal(FRAME_MESSAGE.errors), errors: z.array(z.unknown()) }),
  z.object({ type: z.literal(FRAME_MESSAGE.scroll), ratio: z.number() }),
  // `url` is the page the frame now holds; absent from pages rendered before it was sent.
  z.object({ type: z.literal(FRAME_MESSAGE.ready), url: z.optional(z.string()) }),
  keySchema,
  // The frame agent (web/frame-agent): the first state is its hello, so hearing one means the proxy's scripts ran.
  z.object({
    type: z.literal(FRAME_MESSAGE.agentState),
    /** Fresh per document, so a late word from the page the frame just left is not taken for the new one's. */
    doc: z.string(),
    readyState: z.enum(['loading', 'interactive', 'complete']),
    /** The body has children: painted enough to show, whatever `readyState` claims. */
    hasBody: z.boolean(),
    /** doc.html's PDF or image, with no element tree for the element tools. */
    isDocument: z.boolean(),
    /** A fresh document otherwise says where it is only by scrolling. Absent from pages rendered before it was sent. */
    scrollY: z.optional(z.number()),
  }),
  z.object({ type: z.literal(FRAME_MESSAGE.agentScroll), x: z.number(), y: z.number(), innerHeight: z.number() }),
  z.object({
    type: z.literal(FRAME_MESSAGE.agentPointer),
    kind: z.enum(['move', 'down', 'wheel']),
    clientX: z.number(),
    clientY: z.number(),
    /** The page's scroll offset when the event fired, so a document Y never mixes two frames' worth of scroll. */
    scrollY: z.number(),
    button: z.number(),
  }),
  // The proxy's own error page for a frame request, so the viewer can name the failure without reading the body.
  z.object({ type: z.literal(FRAME_MESSAGE.proxyError), label: z.enum(PROXY_ERROR_LABELS) }),
  // Every job's position, pushed whenever any of them, or the viewport, changes.
  z.object({
    type: z.literal(FRAME_MESSAGE.anchorsResolved),
    doc: z.string(),
    results: z.array(anchorResultSchema),
    viewport: frameViewportSchema,
    held: z.optional(heldAnchorsSchema),
  }),
  z.object({
    type: z.literal(FRAME_MESSAGE.picked),
    req: z.number(),
    doc: z.string(),
    target: z.optional(targetElementSchema),
    pdf: z.optional(pageAnchorSchema),
    pdfEnd: z.optional(pageAnchorSchema),
  }),
  z.object({ type: z.literal(FRAME_MESSAGE.resolved), req: z.number(), doc: z.string(), result: anchorResultSchema }),
  z.object({
    type: z.literal(FRAME_MESSAGE.checked),
    req: z.number(),
    doc: z.string(),
    ...pageCheckSchema.shape,
  }),
  // doc.html's pages in order, once they are laid out and again whenever that layout can move.
  z.object({ type: z.literal(FRAME_MESSAGE.docPages), doc: z.string(), pages: z.array(pageSpanSchema) }),
  // One page in miniature, for the viewer's page list.
  z.object({
    type: z.literal(FRAME_MESSAGE.docThumb),
    doc: z.string(),
    page: z.number(),
    src: z.string().check(z.startsWith('data:image/')),
  }),
  // doc.html's video: once it can play, then on every frame it plays and every change to it.
  z.object({ type: z.literal(FRAME_MESSAGE.docVideo), ...videoStateSchema.shape }),
  // The embedded demo room to the landing page: its page did not render, so the poster should stand in.
  z.object({ type: z.literal(FRAME_MESSAGE.demoFailed) }),
  // The line boxes of `DEMO_ROOM.quote` in the room's own viewport px; empty when the article no longer has it.
  z.object({ type: z.literal(FRAME_MESSAGE.demoQuote), rects: z.array(selectionRectSchema) }),
]);

export type FrameMessage = z.infer<typeof frameMessageSchema>;

/** What the viewer asks of the frame agent; the agent obeys only its parent at the app's origin. */
export const agentCommandSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal(AGENT_COMMAND.freeze), on: z.boolean() }),
  z.object({ type: z.literal(AGENT_COMMAND.still) }),
  z.object({ type: z.literal(AGENT_COMMAND.scrollBy), dx: z.number(), dy: z.number() }),
  z.object({ type: z.literal(AGENT_COMMAND.scrollTo), top: z.number(), smooth: z.boolean() }),
  z.object({ type: z.literal(AGENT_COMMAND.hideScrollbars) }),
  z.object({ type: z.literal(AGENT_COMMAND.anchors), jobs: z.array(anchorJobSchema) }),
  /** Bind the document point (x, y) to what is under it; `anchor` is the point stored, when it differs. */
  z.object({
    type: z.literal(AGENT_COMMAND.pick),
    req: z.number(),
    x: z.number(),
    y: z.number(),
    anchor: z.optional(z.object({ x: z.number(), y: z.number() })),
    /** The far corner of the box being bound, which a document anchors as well. */
    end: z.optional(z.object({ x: z.number(), y: z.number() })),
    /** An empty spot binds to the body rather than to nothing, as a dragged pin does. */
    orBody: z.boolean(),
  }),
  z.object({ type: z.literal(AGENT_COMMAND.resolve), req: z.number(), job: anchorJobSchema }),
  z.object({ type: z.literal(AGENT_COMMAND.check), req: z.number() }),
]);

export type AgentCommand = z.infer<typeof agentCommandSchema>;

export const docCommandSchema = z.discriminatedUnion('type', [
  /** The thumbnails wanted now, in order. Each list replaces the last, so pages scrolled past are never drawn. */
  z.object({ type: z.literal(DOC_COMMAND.thumbs), doc: z.string(), pages: z.array(z.number()) }),
  /** What to change about the video; anything left out stays as it is. */
  z.object({
    type: z.literal(DOC_COMMAND.video),
    doc: z.string(),
    time: z.optional(z.number()),
    playing: z.optional(z.boolean()),
    muted: z.optional(z.boolean()),
    rate: z.optional(z.number().check(z.gte(0.25), z.lte(4))),
  }),
]);
export type DocCommand = z.infer<typeof docCommandSchema>;

/** Commands travel by `postMessage` alone, so they work the same once the frame is cross-origin. */
export function tellFrameAgent({
  frame,
  command,
}: {
  frame: { readonly contentWindow: Pick<Window, 'postMessage'> | null } | null | undefined;
  command: AgentCommand | DocCommand;
}) {
  frame?.contentWindow?.postMessage(command, proxyFrameOrigin());
}

export type ParentMessage =
  | { type: typeof PARENT_MESSAGE.scrollSync; on: boolean }
  | { type: typeof PARENT_MESSAGE.scrollTo; ratio: number };

interface FrameLike {
  readonly contentWindow: object | null;
}

/** Where proxied pages are served from: the app's own origin until they move to one of their own. */
export const proxyFrameOrigin = (): string => globalThis.location?.origin ?? '';

/**
 * The one listener for frame messages. Anything that is not from one of `frames` at `origin`,
 * or does not parse, never reaches `handler`. `frames` is read per event because refs change.
 */
export function onFrameMessage<F extends FrameLike>({
  frames,
  origin,
  handler,
  host = window,
}: {
  frames: () => ReadonlyArray<F | null | undefined>;
  /** The framed document's origin. `source` alone passes a frame that navigated somewhere else. */
  origin: string;
  handler: (delivery: { message: FrameMessage; frame: F }) => void;
  host?: Pick<EventTarget, 'addEventListener' | 'removeEventListener'>;
}): () => void {
  const listener = (e: Event) => {
    if (!(e instanceof MessageEvent) || !e.source || e.origin !== origin) return;
    const frame = frames().find((candidate) => candidate?.contentWindow === e.source);
    if (!frame) return;
    const parsed = frameMessageSchema.safeParse(e.data);
    if (parsed.success) handler({ message: parsed.data, frame });
  };
  host.addEventListener('message', listener);
  return () => host.removeEventListener('message', listener);
}
