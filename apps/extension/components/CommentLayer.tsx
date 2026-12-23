import type { CaptureViewport, TargetElement } from '@marklayer/types/ops';
import { cn } from '@marklayer/ui/cn';
import { useSignalEffect } from '@preact/signals';
import { useCallback, useState } from 'preact/hooks';
import { applyAnchorDelta } from '../lib/anchor';
import { checkRequest, flashAnnotation } from '../lib/checkFix';
import { host } from '../lib/host-config';
import { hostMutationTick, scrollTick } from '../lib/host-mutations';
import { operations, pushOp, rootComments } from '../lib/ops';
import { snapshotPin } from '../lib/pin-shot';
import { MARKER_LAYER } from '../lib/popover';
import { color } from '../lib/prefs';
import { viewportRedactions } from '../lib/redact';
import { scrollOffset, scrollPageTo, toClient, toDoc } from '../lib/scroller';
import { captureTarget, pickElementAtPoint } from '../lib/selector';
import { fileUrl, transcribeFile, uploadFile } from '../lib/share';
import { activeTool } from '../lib/tool-state';
import { CommentPin } from './CommentPin';
import { CommentPopover } from './CommentPopover';

interface PopoverState {
  x: number;
  y: number;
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

  const onClick = useCallback((e: MouseEvent) => {
    if (activeTool.value !== 'comment') return;
    const { x, y } = toDoc({ x: e.clientX, y: e.clientY });
    const el = pickElementAtPoint(e.clientX, e.clientY);
    const target = el ? captureTarget({ el, anchor: { x, y } }) : undefined;
    const captureViewport = { width: innerWidth, height: innerHeight };
    const shoot = host.capabilities.capture;
    // Read at the click: the page can scroll before the async capture lands.
    const marks = { ops: operations.peek(), origin: scrollOffset(window) };
    const snapshot = shoot
      ? snapshotPin({
          shoot,
          pin: { x: e.clientX, y: e.clientY },
          viewport: { x: 0, y: 0, width: innerWidth, height: innerHeight },
          color: color.value,
          redactions: viewportRedactions,
          marks,
        })
      : Promise.resolve(null);
    setPopover({ x, y, target, captureViewport, snapshot });
  }, []);

  return (
    <>
      {/* The click-capture is a sibling, not the pins' parent: MARKER_LAYER lifts above the
          toolbar while a card is held, and a lifted capture would take the toolbar's clicks. */}
      <div
        class="fixed inset-0 z-2147483646"
        onClick={onClick}
        style={{
          pointerEvents: activeTool.value === 'comment' ? 'auto' : 'none',
          cursor: activeTool.value === 'comment' ? 'crosshair' : 'default',
        }}
      />
      <div class={cn(MARKER_LAYER, 'pointer-events-none')}>
        {rootComments.value.map((c) => (
          <CommentPin key={c.id} op={c} />
        ))}

        {popover && <Draft popover={popover} onClose={() => setPopover(null)} />}
      </div>
    </>
  );
}

/** Its own component so scroll and reflow re-render the open card, not every pin beside it. */
function Draft({ popover, onClose }: { popover: PopoverState; onClose: () => void }) {
  scrollTick.value;
  hostMutationTick.value;
  const { target, captureViewport } = popover;
  return (
    <CommentPopover
      at={{ x: popover.x, y: popover.y }}
      anchorAt={toClient(applyAnchorDelta(target, { docX: popover.x, docY: popover.y }))}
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
  );
}
