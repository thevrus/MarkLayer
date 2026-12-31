import { CommentPinCard } from '@ext/components/CommentPinCard';
import { threadCard } from '@ext/components/ThreadCard';
import { movePin } from '@ext/lib/ops';
import { fileUrl, uploadFile } from '@ext/lib/share';
import type { CommentOp } from '@ext/lib/types';
import { canReply, commentCenter, regionEnd } from '@marklayer/types/ops';
import { cn } from '@marklayer/ui/cn';
import { pointAt, regionNow } from './anchor-jobs';
import { cardFlip, frameViewport } from './iframeOverlay';
import { annotationPanelOpen, focusedAnnotationId } from './ui-state';
import { viewerLink } from './viewer/viewerLink';
import { openAnnotation } from './viewer-actions';
import { compactChrome, cssScale, hoverless } from './viewer-state';

interface Props {
  op: CommentOp;
  scrollY: number;
  /** A dragged pin re-anchors in the viewer's frame; without one (the landing) pins stay put. */
  movable?: boolean;
}

export function WebCommentPin({ op, scrollY, movable = false }: Props) {
  // The frame agent keeps this current through reflows; until it answers, the stored point holds.
  const { x: docX, y: docY, strategy } = pointAt({ resolved: viewerLink.resolved.value, id: op.id, at: op });
  const region = regionNow({ op, resolved: viewerLink.resolved.value });
  const { lost, hidden } = viewerLink.resolved.value.get(op.id) ?? {};
  const left = docX;
  const top = docY - scrollY;
  const { flipH, flipV } = cardFlip({ x: left, y: top, reach: { x: 320, y: 400 } });

  // Don't render reply comments as pins — they're shown inside the parent's card
  if (!canReply(op)) return null;

  return (
    <CommentPinCard
      op={op}
      left={left}
      top={top}
      region={region}
      flipH={flipH}
      flipV={flipV}
      drift={hidden ? 'hidden' : lost ? 'lost' : strategy === 'text' ? 'text' : undefined}
      cardClass={cn(threadCard, 'max-h-[400px]')}
      // A phone fits a desktop page at a quarter size; the pin is a control, not
      // part of the page, so it keeps its own size to stay tappable. The dot only:
      // a narrow desktop window still hovers, and its card must not grow with it.
      // A string, since Preact suffixes a bare number with px.
      pinStyle={compactChrome.value ? { scale: String(1 / cssScale.value) } : undefined}
      // Hover previews the thread; a click opens it in the sidebar.
      hoverCard={!hoverless.value}
      active={annotationPanelOpen.value && focusedAnnotationId.value === op.id}
      onPinClick={(e) => {
        // The overlay under the pin places a new comment on a click.
        e.stopPropagation();
        openAnnotation(op.id);
      }}
      move={
        movable
          ? {
              scale: cssScale.value,
              drop: async (d) => {
                const to = { x: docX + d.x, y: docY + d.y, region };
                // An empty spot binds to the body rather than losing the anchor.
                const anchors = await viewerLink.pick({
                  key: `move:${op.id}`,
                  ...commentCenter(to),
                  anchor: { x: to.x, y: to.y },
                  end: regionEnd(to),
                  orBody: true,
                });
                if (anchors) movePin({ opId: op.id, to, anchors, captureViewport: frameViewport() });
              },
            }
          : undefined
      }
      upload={uploadFile}
      resolveUrl={fileUrl}
    />
  );
}
