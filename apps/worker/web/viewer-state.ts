import type { RectLike } from '@ext/lib/measure';
import { areas, comments, operations, placeOp, pushOp, selections } from '@ext/lib/ops';
import { canWrite } from '@ext/lib/session-rights';
import type { DeviceMode, DrawOp } from '@ext/lib/types';
import { opVideoTime } from '@marklayer/types/ops';
import { computed, signal } from '@preact/signals';
import { captureOnce } from './analytics';
import { nextLargeStop } from './zoomScale';

/** No URL matched: the marketing page, not a room. Settled by `bootFromUrl`. */
export const isLanding = signal(true);

export const narrowViewport = signal(false);
/**
 * No pointer can hover here, so a thread that opens on hover would never open.
 * A tap on a pin opens it in the panel instead.
 */
export const hoverless = signal(false);

/** The viewer on a phone-width screen: a phone bar and sheets in place of the
 *  desktop chrome. The landing keeps its own narrow layout. */
export const compactChrome = computed(() => !isLanding.value && narrowViewport.value);

/** What the phone bar offers. The rest need a hover, a drag precise to the pixel, or a modifier key. */
export const PHONE_TOOLS = [
  { tool: 'navigate', label: 'Move' },
  { tool: 'comment', label: 'Comment' },
] as const;

export const iframeScrollY = signal(0);
/** CSS transform scale — how much the locked container is visually scaled to fit the viewer */
export const cssScale = signal(1);
/** Where a phone puts the scaled frame so that the video in it fills the stage; null when the frame is laid out as usual. */
export const videoOffset = signal<{ left: number; top: number } | null>(null);
/** The frame's box in the viewport, for layers portalled over it. Kept by `useFrameRectTracker`. */
export const frameRect = signal<RectLike | null>(null);

/** `?still=1`: the page under review does not scroll. The landing page embeds a
 * room this way: a wheel over the window then chains to the page around it
 * instead of scrolling a second document inside the first. */
export const isStillFrame = signal(false);
/** The web chrome's name for `!canWrite`; the rule itself lives in `session-rights`. */
export const isReadonly = computed(() => !canWrite.value);

export const deviceMode = signal<DeviceMode>('desktop');
export const DEVICE_WIDTHS: Record<DeviceMode, number> = { desktop: 0, tablet: 768, mobile: 390 };

/** A device frame takes its panels beside it; desktop and the phone lay them over the page. */
export const panelsDocked = computed(() => deviceMode.value !== 'desktop' && !compactChrome.value);

/** The read-only "all devices" view over the stage; picking a frame sets `deviceMode` and closes it. */
export const deviceOverview = signal(false);

/**
 * Viewer zoom for the iframe+canvas composite.
 * - 'auto' (default): fits available width, downscaling or upscaling up to `MAX_AUTO_UPSCALE`.
 * - number: an explicit factor, one of the stops on the slider's scale (`zoomScale.ts`).
 * Drawings stay pixel-aligned at any zoom because the iframe and canvas share the same transform wrapper.
 */
export type ViewerZoom = number | 'auto';
/** Ceiling on how far 'auto' zoom will upscale a narrow capture to fill available width. */
export const MAX_AUTO_UPSCALE = 2;

export const viewerZoom = signal<ViewerZoom>('auto');

/** Step to the next/previous large stop relative to the current effective scale. */
export function stepZoom(dir: 1 | -1) {
  const next = nextLargeStop({ from: viewerZoom.value === 'auto' ? cssScale.value : viewerZoom.value, dir });
  if (next !== null) viewerZoom.value = next;
}

/** Where the video in the frame is, in seconds; null when the page does not play. */
export const videoMoment = signal<number | null>(null);
/** The moment a note still being written was placed on, which holds if the video is played on meanwhile. */
export const placedMoment = signal<number | null>(null);

/** How long a mark stays up once its moment has passed, so it can be read while the video plays. */
const MARK_HOLD_SECONDS = 2;
/** A seek lands on the nearest frame, which can be a little before the moment asked for. */
const SEEK_SLACK_SECONDS = 0.05;

const showsAt = ({ at, now }: { at: number; now: number }) =>
  now >= at - SEEK_SLACK_SECONDS && now <= at + MARK_HOLD_SECONDS;

/** Ids of the marks from other moments. A string first: the clock ticks every frame, and only a changed list re-renders. */
const awayKey = computed(() => {
  const now = videoMoment.value;
  const away: string[] = [];
  for (const op of operations.value) {
    const at = opVideoTime(op);
    if (at !== undefined && (now === null || !showsAt({ at, now }))) away.push(op.id);
  }
  return away.join('\n');
});
const awayIds = computed(() => new Set(awayKey.value.split('\n')));

/** A redaction hides its spot for the whole video, and a guide is a ruler; every other mark belongs to one moment. */
function atMoment(op: DrawOp): DrawOp {
  const time = placedMoment.peek() ?? videoMoment.peek();
  if (time === null) return op;
  const videoTime = Math.round(time * 1000) / 1000;
  switch (op.tool) {
    case 'comment':
    case 'area':
    case 'text':
    case 'selection':
    case 'rectangle':
    case 'circle':
    case 'line':
    case 'pen':
    case 'eraser':
    case 'highlight':
      return { ...op, videoTime };
    default:
      return op;
  }
}

export function pushDeviceOp(op: DrawOp) {
  // Gates session replay, which needs a stable event name of its own — the first
  // `annotation_created` of a session would do as a number, but not as a trigger.
  captureOnce('annotation_started', { tool: op.tool });
  return pushOp({ ...atMoment(op), device: deviceMode.value });
}

/** Same device tagging, for ops the app places itself — never counts as the visitor annotating. */
export function seedDeviceOp(op: DrawOp) {
  placeOp({ ...op, device: deviceMode.value });
}

/** Ops without a device tag were drawn at desktop width. */
export function opMatchesDevice(op: { device?: string }): boolean {
  return (op.device ?? 'desktop') === deviceMode.value;
}

/** Drawn at this width and, on a video, at the moment now showing. */
export const opOnScreen = (op: DrawOp): boolean => opMatchesDevice(op) && !awayIds.value.has(op.id);

/**
 * The on-screen op views, computed once rather than per render. The stage
 * re-renders on every scroll frame of the proxied page, and scrolling changes
 * neither the op list nor `deviceMode` — filtering inline redid the whole pass
 * each frame.
 */
export const screenSelections = computed(() => selections.value.filter(opOnScreen));
export const screenAreas = computed(() => areas.value.filter(opOnScreen));
export const screenComments = computed(() => comments.value.filter(opOnScreen));

/** At this width whatever the moment, for anchoring: a mark coming on screen already has its place. */
export const deviceSelections = computed(() => selections.value.filter(opMatchesDevice));
export const deviceAreas = computed(() => areas.value.filter(opMatchesDevice));
export const deviceComments = computed(() => comments.value.filter(opMatchesDevice));
