import type { AnchorResult, HeldAnchors } from '../../shared/frame-protocol';

/**
 * Which anchors stay put on screen while the page scrolls (a sticky header, a fixed bar): their document
 * position moves exactly as far as the page did. Read off the positions, as "sticky" alone does not say stuck.
 */
export function heldTracker() {
  let ids: string[] = [];
  let last = { scrollY: 0, y: new Map<string, number>() };

  return ({ results, scrollY }: { results: readonly AnchorResult[]; scrollY: number }): HeldAnchors | undefined => {
    const moved = scrollY - last.scrollY;
    // Without a scroll this is a reflow, which says nothing about what is stuck.
    if (Math.abs(moved) >= 1) {
      const stays = ({ id, y }: AnchorResult) => {
        const before = last.y.get(id);
        return before !== undefined && Math.abs(y - before - moved) < 1;
      };
      ids = results.filter(stays).map((r) => r.id);
    }
    last = { scrollY, y: new Map(results.map((r) => [r.id, r.y])) };
    return ids.length > 0 ? { ids, scrollY } : undefined;
  };
}
