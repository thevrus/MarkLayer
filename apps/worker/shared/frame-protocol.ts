import { z } from 'zod/mini';
import { AGENT_COMMAND, FRAME_MESSAGE, PARENT_MESSAGE } from './frame-names';
import { FIREWALL_IDS, PROXY_ERROR_LABELS } from './proxy-errors';

/**
 * What crosses between a proxied page and the app that frames it. The proxy's injected
 * scripts interpolate these names and the viewer, Compare and DeviceOverview parse through
 * this module, so neither side holds its own copy of a string.
 */
export { AGENT_COMMAND, FRAME_MESSAGE, PARENT_MESSAGE };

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

/** doc.html's stamp: a PDF or an image, with no element tree to inspect and no responsive layout to resize. */
export const isDocumentFrame = (
  doc: { documentElement?: { dataset: Record<string, string | undefined> } | null } | null | undefined,
): boolean => doc?.documentElement?.dataset.doc === '1';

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
  z.object({ type: z.literal(FRAME_MESSAGE.agentMutation) }),
  // The proxy's own error page for a frame request, so the viewer can name the failure without reading the body.
  z.object({ type: z.literal(FRAME_MESSAGE.proxyError), label: z.enum(PROXY_ERROR_LABELS) }),
]);

export type FrameMessage = z.infer<typeof frameMessageSchema>;

/** What the viewer asks of the frame agent; the agent obeys only its parent at the app's origin. */
export const agentCommandSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal(AGENT_COMMAND.freeze), on: z.boolean() }),
  z.object({ type: z.literal(AGENT_COMMAND.still) }),
  z.object({ type: z.literal(AGENT_COMMAND.scrollBy), dx: z.number(), dy: z.number() }),
  z.object({ type: z.literal(AGENT_COMMAND.scrollTo), top: z.number(), smooth: z.boolean() }),
  z.object({ type: z.literal(AGENT_COMMAND.reload) }),
]);

export type AgentCommand = z.infer<typeof agentCommandSchema>;

/** Commands travel by `postMessage` alone, so they work the same once the frame is cross-origin. */
export function tellFrameAgent({
  frame,
  command,
}: {
  frame: { readonly contentWindow: Pick<Window, 'postMessage'> | null } | null | undefined;
  command: AgentCommand;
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
