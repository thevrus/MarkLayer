import type { PageSpan } from '../../shared/frame-protocol';

/**
 * Zooms the frame to the video alone. Its box keeps the room's document px, so marks stay where they
 * were drawn; only the black either side of the picture goes off screen.
 */
export function fitVideo({
  box,
  stage,
  frameWidth,
  maxScale,
}: {
  box: PageSpan;
  stage: { width: number; height: number };
  frameWidth: number;
  maxScale: number;
}) {
  const scale = Math.min(maxScale, stage.width / box.width, stage.height / box.height);
  return {
    scale,
    // The video is centred across the frame, so centring one centres the other.
    left: (stage.width - frameWidth * scale) / 2,
    top: (stage.height - box.height * scale) / 2 - box.top * scale,
  };
}
