import { MentionText } from '@ext/components/MentionText';
import { SelectionMarker } from '@ext/components/SelectionMarker';
import { threadCard } from '@ext/components/ThreadCard';
import { rectsFromDelta } from '@ext/lib/anchor';
import { CardHold, useHoldLatch } from '@ext/lib/card-hold';
import { useMarkHover } from '@ext/lib/mark-hover';
import { hexToRgba } from '@ext/lib/renderer';
import { fileUrl, uploadFile } from '@ext/lib/share';
import { getCommentStatus } from '@ext/lib/status-ui';
import type { SelectionOp } from '@ext/lib/types';
import { isSettled } from '@marklayer/types/ops';
import { cn } from '@marklayer/ui/cn';
import { deltaOf } from './anchor-jobs';
import { cardFlip } from './iframeOverlay';
import { annotationPanelOpen, focusedAnnotationId } from './ui-state';
import { viewerLink } from './viewer/viewerLink';

interface Props {
  op: SelectionOp;
  scrollY: number;
}

export function WebSelectionHighlight({ op, scrollY }: Props) {
  const status = getCommentStatus(op);
  const resolved = isSettled(status);
  const hold = useHoldLatch();
  const delta = deltaOf({ resolved: viewerLink.resolved.value, id: op.id });
  // The frame measured the words themselves: they are already where they sit now.
  const anchored =
    'rects' in delta && delta.rects
      ? rectsFromDelta({ rects: delta.rects, delta: { dx: 0, dy: 0, scaleX: 1, scaleY: 1, strategy: delta.strategy } })
      : rectsFromDelta({ rects: op.rects, delta });
  const peek = useMarkHover(
    anchored?.rects.map((r) => ({ x: r.x, y: r.y - scrollY, width: r.width, height: r.height })) ?? [],
  );
  const lift = hold.held || peek;
  // The annotation open in the sidebar: its words sit under a deeper wash while stepped to.
  const active = annotationPanelOpen.value && focusedAnnotationId.value === op.id;
  if (!op.rects.length || !anchored) return null;
  const { x: anchorX, y: anchorY, rects, strategy } = anchored;

  // Parked in the margin beside the first line, not on the corner of it: a disc
  // centred on the anchor sits on the selection's own first letter, which is the
  // one character the quote can least afford to lose.
  const firstRect = rects[0];
  const markerX = Math.max(2, anchorX - 22);
  const markerY = anchorY - scrollY + (firstRect ? firstRect.height / 2 - 8 : -8);
  const { flipH, flipV } = cardFlip({ x: markerX, y: markerY, reach: { x: 340, y: 400 } });

  return (
    <CardHold value={hold.report}>
      {rects.map((r, i) => (
        <div
          key={`${op.id}-${i}`}
          class="absolute pointer-events-none"
          style={{
            left: r.x,
            top: r.y - scrollY,
            width: r.width,
            height: r.height,
            background: resolved
              ? active
                ? 'color-mix(in oklch, var(--color-ml-resolved) 20%, transparent)'
                : 'color-mix(in oklch, var(--color-ml-resolved) 10%, transparent)'
              : hexToRgba(op.color, active ? 0.42 : 0.25),
            borderRadius: 2,
          }}
        />
      ))}

      <SelectionMarker
        op={op}
        status={status}
        x={markerX}
        y={markerY}
        flipH={flipH}
        flipV={flipV}
        lift={lift}
        drifted={strategy === 'text'}
        cardClass={cn(threadCard, 'max-h-[400px]')}
        upload={uploadFile}
        resolveUrl={fileUrl}
      >
        {op.comment && <MentionText text={op.comment} mentions={op.mentions} />}
      </SelectionMarker>
    </CardHold>
  );
}
