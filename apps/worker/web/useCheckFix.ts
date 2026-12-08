import { checkRequest, flashAnnotation } from '@ext/lib/checkFix';
import { operations } from '@ext/lib/ops';
import { type Signal, useSignalEffect } from '@preact/signals';
import type { RefObject } from 'preact';
import { AGENT_COMMAND, tellFrameAgent } from '../shared/frame-protocol';
import { resolveAnchors } from './iframeOverlay';

/**
 * "Check it": reload the proxied page so it shows what the agent changed, then
 * scroll to the annotation and light its pin. The reload is the whole point
 * here: unlike the extension, the frame is a cached copy of someone else's
 * page, and nothing the agent did can show up without fetching it again.
 */
export function useCheckFix({
  frameRef,
  agentPresent,
  markLoading,
  scrollTo,
}: {
  frameRef: RefObject<HTMLIFrameElement>;
  /** The page in the frame runs the agent, so it can reload itself where it now is. */
  agentPresent: Signal<boolean>;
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
        // Step 4 of moving the page to its own origin: anchors still resolve against the frame's document.
        const doc = frame.contentDocument;
        if (op?.tool !== 'comment' || !doc) return;
        // A frame tick later, so the page has laid out before the anchor is measured.
        requestAnimationFrame(() => {
          const { y } = resolveAnchors({ target: op.target, pdf: op.pdf, docX: op.x, docY: op.y, doc });
          scrollTo(y);
          flashAnnotation(id);
        });
      },
      { once: true },
    );
    const present = agentPresent.peek();
    markLoading();
    // Without the agent there is no one inside to ask; reassigning `src` refetches from outside.
    if (present) tellFrameAgent({ frame, command: { type: AGENT_COMMAND.reload } });
    else {
      const { src } = frame;
      frame.src = src;
    }
  });
}
