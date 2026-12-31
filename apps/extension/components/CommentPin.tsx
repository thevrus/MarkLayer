import { cn } from '@marklayer/ui/cn';
import { isAnchorLost, resolveSpot } from '../lib/anchor';
import { geist } from '../lib/geist';
import { hostMutationTick, scrollTick } from '../lib/host-mutations';
import { dropPinOnPage } from '../lib/pin-drag';
import { toClient } from '../lib/scroller';
import { fileUrl, uploadFile } from '../lib/share';
import type { CommentOp } from '../lib/types';
import { CommentPinCard } from './CommentPinCard';

const CARD_WIDTH = 320;

export function CommentPin({ op }: { op: CommentOp }) {
  scrollTick.value; // subscribe so positions track host-page scroll without parent re-renders
  hostMutationTick.value; // re-resolve anchor on SPA route / DOM reflow
  const { x: docX, y: docY, region, strategy, hidden } = resolveSpot({ target: op.target, spot: op });
  const lost = isAnchorLost({ target: op.target, strategy, fallback: { docX: op.x, docY: op.y } });
  const { x: left, y: top } = toClient({ x: docX, y: docY });

  return (
    <CommentPinCard
      op={op}
      left={left}
      top={top}
      region={region}
      flipH={left + CARD_WIDTH + 20 > window.innerWidth}
      flipV={top > window.innerHeight / 2}
      drift={hidden ? 'hidden' : lost ? 'lost' : strategy === 'text' ? 'text' : undefined}
      cardClass={cn(geist.surfaceSmall, 'max-h-[70vh] overscroll-contain')}
      move={{ scale: 1, drop: (by) => dropPinOnPage({ opId: op.id, from: { x: docX, y: docY, region }, delta: by }) }}
      upload={uploadFile}
      resolveUrl={fileUrl}
    />
  );
}
