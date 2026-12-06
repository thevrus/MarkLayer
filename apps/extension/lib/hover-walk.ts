interface HoverWalk {
  el: Element;
  /** Elements climbed from, nearest last, so stepping down retraces the path. */
  stack: Element[];
}

function sameBox(a: Element, b: Element): boolean {
  const x = a.getBoundingClientRect();
  const y = b.getBoundingClientRect();
  return x.left === y.left && x.top === y.top && x.width === y.width && x.height === y.height;
}

/**
 * One widen/narrow step; null when there is nowhere to go. Widening skips ancestors
 * that draw the same box, so every step visibly changes, and stops below <body>.
 */
export function stepHover({ el, stack, dir }: HoverWalk & { dir: 'up' | 'down' }): HoverWalk | null {
  if (dir === 'up') {
    const { body, documentElement } = el.ownerDocument;
    let parent = el.parentElement;
    while (parent && parent !== body && parent !== documentElement && sameBox(parent, el))
      parent = parent.parentElement;
    if (!parent || parent === body || parent === documentElement) return null;
    return { el: parent, stack: [...stack, el] };
  }
  const last = stack[stack.length - 1];
  if (last) return { el: last, stack: stack.slice(0, -1) };
  const child = el.firstElementChild;
  return child ? { el: child, stack } : null;
}

/** A burst ends once the wheel is quiet this long; a flick and its momentum tail are one burst, one step. */
const WHEEL_STEP_MS = 60;

type WheelLike = Pick<WheelEvent, 'altKey' | 'deltaY' | 'timeStamp' | 'preventDefault' | 'stopPropagation'>;

/**
 * Alt+wheel handler: up widens, down narrows. Claims the wheel (no page scroll) only
 * while `active`, so a bare wheel and an idle Alt+wheel still scroll the page.
 */
export function altWheelWalker({
  active,
  step,
}: {
  active: () => boolean;
  step: (dir: 'up' | 'down') => void;
}): (e: WheelLike) => void {
  let last = Number.NEGATIVE_INFINITY;
  return (e) => {
    if (!e.altKey || e.deltaY === 0 || !active()) return;
    e.preventDefault();
    e.stopPropagation();
    const gap = e.timeStamp - last;
    last = e.timeStamp;
    if (gap < WHEEL_STEP_MS) return;
    step(e.deltaY < 0 ? 'up' : 'down');
  };
}
