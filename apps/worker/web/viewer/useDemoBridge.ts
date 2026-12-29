import { type Signal, useSignalEffect } from '@preact/signals';
import { FRAME_MESSAGE, type FrameMessage } from '../../shared/frame-protocol';
import { cssScale, iframeScrollY, isStillFrame } from '../viewer-state';
import type { RenderFailure } from '../viewerFrame';
import { DEMO_QUOTE_JOB, viewerLink } from './viewerLink';

const tellLanding = (message: FrameMessage) => window.parent.postMessage(message, location.origin);

/** What the room embedded on the landing page tells it: whether there is a page to show, and where its words sit. */
export function useDemoBridge({
  frameRef,
  iframeLoaded,
  renderFailed,
}: {
  frameRef: { current: HTMLIFrameElement | null };
  iframeLoaded: Signal<boolean>;
  renderFailed: Signal<RenderFailure | null>;
}): void {
  useSignalEffect(() => {
    if (!isStillFrame.value) return;
    if (renderFailed.value) tellLanding({ type: FRAME_MESSAGE.demoFailed });
    else if (iframeLoaded.value) tellLanding({ type: FRAME_MESSAGE.ready });
  });

  useSignalEffect(() => {
    if (!isStillFrame.value || !iframeLoaded.value) return;
    const scale = cssScale.value;
    const scrollY = iframeScrollY.value;
    const rects = viewerLink.resolved.value.get(DEMO_QUOTE_JOB)?.rects ?? [];
    // The frame's box is read a frame late, once a new scale has reached the layout.
    const raf = requestAnimationFrame(() => {
      const box = frameRef.current?.getBoundingClientRect();
      if (!box) return;
      tellLanding({
        type: FRAME_MESSAGE.demoQuote,
        rects: rects.map((r) => ({
          x: box.left + r.x * scale,
          y: box.top + (r.y - scrollY) * scale,
          width: r.width * scale,
          height: r.height * scale,
        })),
      });
    });
    return () => cancelAnimationFrame(raf);
  });
}
