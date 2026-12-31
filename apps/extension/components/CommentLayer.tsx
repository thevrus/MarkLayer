import { type CaptureViewport, type CommentSpot, commentCenter, type TargetElement } from '@marklayer/types/ops';
import { cn } from '@marklayer/ui/cn';
import { type ReadonlySignal, useSignalEffect } from '@preact/signals';
import { useState } from 'preact/hooks';
import { applyAnchorDelta, resolveSpot } from '../lib/anchor';
import { checkRequest, flashAnnotation } from '../lib/checkFix';
import { host } from '../lib/host-config';
import { hostMutationTick, scrollTick } from '../lib/host-mutations';
import { operations, pushOp, rootComments } from '../lib/ops';
import { snapshotPin } from '../lib/pin-shot';
import { MARKER_LAYER } from '../lib/popover';
import { color } from '../lib/prefs';
import { viewportRedactions } from '../lib/redact';
import { useRegionDrag } from '../lib/region-drag';
import { scrollOffset, scrollPageTo, toClient, toDoc } from '../lib/scroller';
import { captureTarget, pickElementAtPoint } from '../lib/selector';
import { fileUrl, transcribeFile, uploadFile } from '../lib/share';
import { activeTool } from '../lib/tool-state';
import { CommentPin } from './CommentPin';
import { CommentPopover } from './CommentPopover';
import { RegionBox } from './RegionBox';

interface PopoverState {
  spot: CommentSpot;
  /** Taken at the click: the page can reflow or zoom before Post, and the anchor must match what was clicked. */
  target: TargetElement | undefined;
  captureViewport: CaptureViewport;
  /** The screenshot around the pin, taken at the click so it shows what was clicked; uploaded only on Post. */
  snapshot: Promise<Blob | null>;
}

export function CommentLayer() {
  const [popover, setPopover] = useState<PopoverState | null>(null);

  // The page is the user's own and already live, so a reload would cost their
  // scroll and form state; scrolling to the anchor and lighting the pin is enough.
  useSignalEffect(() => {
    const id = checkRequest.value;
    if (!id) return;
    checkRequest.value = null;
    const op = rootComments.peek().find((c) => c.id === id);
    if (!op) return;
    const { y } = applyAnchorDelta(op.target, { docX: op.x, docY: op.y });
    scrollPageTo(window, { top: Math.max(0, y - window.innerHeight / 3), behavior: 'smooth' });
    flashAnnotation(id);
  });

  const place = (spot: CommentSpot) => {
    if (activeTool.value !== 'comment') return;
    const pin = { ...spot, ...toClient(spot) };
    const center = commentCenter(pin);
    const el = pickElementAtPoint(center.x, center.y);
    const target = el ? captureTarget({ el, anchor: { x: spot.x, y: spot.y } }) : undefined;
    const captureViewport = { width: innerWidth, height: innerHeight };
    const shoot = host.capabilities.capture;
    // Read at the click: the page can scroll before the async capture lands.
    const marks = { ops: operations.peek(), origin: scrollOffset(window) };
    const snapshot = shoot
      ? snapshotPin({
          shoot,
          pin,
          viewport: { x: 0, y: 0, width: innerWidth, height: innerHeight },
          color: color.value,
          redactions: viewportRedactions,
          marks,
        })
      : Promise.resolve(null);
    setPopover({ spot, target, captureViewport, snapshot });
  };

  const drag = useRegionDrag({
    toDoc: (e) => toDoc({ x: e.clientX, y: e.clientY }),
    onDraw: place,
  });

  return (
    <>
      {/* The click-capture is a sibling, not the pins' parent: MARKER_LAYER lifts above the
          toolbar while a card is held, and a lifted capture would take the toolbar's clicks. */}
      <div
        class="fixed inset-0 z-2147483646"
        onClick={(e) => place(toDoc({ x: e.clientX, y: e.clientY }))}
        {...drag.handlers}
        style={{
          pointerEvents: activeTool.value === 'comment' ? 'auto' : 'none',
          cursor: activeTool.value === 'comment' ? 'crosshair' : 'default',
        }}
      />
      <div class={cn(MARKER_LAYER, 'pointer-events-none')}>
        {rootComments.value.map((c) => (
          <CommentPin key={c.id} op={c} />
        ))}

        <Drawing drawing={drag.drawing} />
        {popover && <Draft popover={popover} onClose={() => setPopover(null)} />}
      </div>
    </>
  );
}

/** The box being dragged out. Its own component so a move re-renders it and not the pins. */
function Drawing({ drawing }: { drawing: ReadonlySignal<CommentSpot | null> }) {
  scrollTick.value;
  const spot = drawing.value;
  return spot && <RegionBox spot={{ ...spot, ...toClient(spot) }} color={color.value} />;
}

/** Its own component so scroll and reflow re-render the open card, not every pin beside it. */
function Draft({ popover, onClose }: { popover: PopoverState; onClose: () => void }) {
  scrollTick.value;
  hostMutationTick.value;
  const { spot, target, captureViewport } = popover;
  const now = resolveSpot({ target, spot });
  const anchorAt = toClient(now);
  return (
    <>
      <RegionBox spot={{ ...now, ...anchorAt }} color={color.value} />
      <CommentPopover
        at={spot}
        anchorAt={anchorAt}
        capture={() => ({ target, captureViewport })}
        push={pushOp}
        onClose={onClose}
        media={{
          upload: uploadFile,
          resolveUrl: fileUrl,
          voice: { transcribe: transcribeFile },
          snapshot: popover.snapshot,
        }}
      />
    </>
  );
}
