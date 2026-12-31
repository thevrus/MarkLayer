import { type CommentSpot, commentRect, REGION_STROKE } from '@marklayer/types/ops';

/**
 * The dashed box of a comment about a region; nothing for one placed by a click.
 * SVG because a CSS dashed border leaves the dash length to the browser.
 */
export function RegionBox({ spot, color, opacity }: { spot: CommentSpot; color: string; opacity?: number }) {
  const box = commentRect(spot);
  if (!box) return null;
  return (
    <svg
      class="absolute pointer-events-none overflow-visible max-w-none"
      style={{ left: box.x, top: box.y, width: box.width, height: box.height, opacity }}
      data-region
      aria-hidden="true"
    >
      <rect
        width="100%"
        height="100%"
        rx={4}
        fill="none"
        stroke={color}
        stroke-width={REGION_STROKE.width}
        stroke-dasharray={REGION_STROKE.dash.join(' ')}
      />
    </svg>
  );
}
