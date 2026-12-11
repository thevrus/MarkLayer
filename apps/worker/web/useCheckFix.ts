import { checkRequest, flashAnnotation } from '@ext/lib/checkFix';
import { operations } from '@ext/lib/ops';
import { useSignalEffect } from '@preact/signals';
import type { RefObject } from 'preact';
import { anchorJob } from './anchor-jobs';
import { viewerLink } from './viewer/viewerLink';

/**
 * "Check it": reload the proxied page so it shows what the agent changed, then
 * scroll to the annotation and light its pin. The reload is the whole point
 * here: unlike the extension, the frame is a cached copy of someone else's
 * page, and nothing the agent did can show up without fetching it again.
 */
export function useCheckFix({
  frameRef,
  markLoading,
  scrollTo,
}: {
  frameRef: RefObject<HTMLIFrameElement | null>;
  markLoading: () => void;
  scrollTo: (y: number) => void;
}) {
  useSignalEffect(() => {
    const id = checkRequest.value;
    if (!id) return;
    checkRequest.value = null;
    const frame = frameRef.current;
    if (!frame) return;

    frame.addEventListener(
      'load',
      () => {
        const op = operations.peek().find((o) => o.id === id);
        if (op?.tool !== 'comment') return;
        // A frame tick later, so the page has laid out before the anchor is measured.
        requestAnimationFrame(async () => {
          const job = anchorJob({ id, target: op.target, pdf: op.pdf, docX: op.x, docY: op.y });
          scrollTo((await viewerLink.resolve(job))?.y ?? op.y);
          flashAnnotation(id);
        });
      },
      { once: true },
    );
    markLoading();
    // Not `location.reload()` inside: the proxy rewrites the page's address to the target's path,
    // so that refetches the app's own route. `src` still holds the proxy URL.
    const { src } = frame;
    frame.src = src;
  });
}
