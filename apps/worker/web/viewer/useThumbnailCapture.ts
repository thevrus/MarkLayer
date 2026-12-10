import { type Signal, useSignalEffect } from '@preact/signals';
import { links, loadSession, sessionLoading, user } from '../dashboard/session';
import { annotationId, currentPageIdx, projectId, projectPages } from '../projects';
import { captureAndUpload, capturedRecently } from '../thumbnail';
import { isStillFrame } from '../viewer-state';
import type { RenderFailure } from '../viewerFrame';
import { thumbnailTarget } from './thumbnailTarget';

/** Long enough for the hero image and web fonts to land after the frame is shown. */
const SETTLE_MS = 2500;

/**
 * Keep the dashboard's picture of a saved link current, from the one place that
 * already has the page rendered. Anyone who does not own the link is skipped,
 * and the server ignores them too.
 */
export function useThumbnailCapture({
  frameRef,
  iframeLoaded,
  renderFailed,
}: {
  frameRef: { current: HTMLIFrameElement | null };
  iframeLoaded: Signal<boolean>;
  renderFailed: Signal<RenderFailure | null>;
}): void {
  useSignalEffect(() => {
    if (isStillFrame.value || !iframeLoaded.value || renderFailed.value) return;
    const id = thumbnailTarget({
      project: projectId.value,
      pages: projectPages.value,
      pageIdx: currentPageIdx.value,
      annotation: annotationId.value,
    });
    if (!id || capturedRecently(id)) return;
    const timer = window.setTimeout(() => {
      const frame = frameRef.current;
      if (!frame) return;
      void (async () => {
        if (sessionLoading.peek()) await loadSession();
        if (!user.peek() || !links.peek().some((link) => link.id === id)) return;
        await captureAndUpload({ frame, id }).catch(() => undefined);
      })();
    }, SETTLE_MS);
    return () => clearTimeout(timer);
  });
}
