import { agentLabel } from '@marklayer/types/agents';
import { cn } from '@marklayer/ui/cn';
import { signal } from '@preact/signals';
import { useId, useLayoutEffect, useMemo, useRef } from 'preact/hooks';
import { AgentMark } from '../lib/agents';
import { faceOf } from '../lib/faces';
import { colorName } from '../lib/prefs';

// Its own chunk (~10 KB gz), fetched by the first avatar drawn, so nothing waits on it.
// Avatars are plain discs until it lands; a failed fetch may retry after a pause.
const renderStamp = signal<typeof import('../lib/stamps').renderStamp | null>(null);
let requested = false;
function loadStamps() {
  if (requested) return;
  requested = true;
  import('../lib/stamps').then(
    (m) => {
      renderStamp.value = m.renderStamp;
    },
    () => {
      setTimeout(() => {
        requested = false;
      }, 10_000);
    },
  );
}

/** XML, not innerHTML: the clip paths and the keyframe `<style>` have to stay in the SVG namespace. */
function Stamp({ markup }: { markup: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const svg = new DOMParser().parseFromString(markup, 'image/svg+xml').documentElement;
    if (svg.tagName.toLowerCase() !== 'svg') return;
    el.replaceChildren(document.importNode(svg, true));
  }, [markup]);
  return <span ref={ref} class="contents" />;
}

const SIZES = {
  sm: 16,
  md: 20,
  lg: 24,
} as const;

/**
 * Presence avatar: a stamp dealt to the person (see `faceOf`), filled with the person's
 * colour, and ringed in that same colour. `stacked` adds the surface-coloured
 * outer ring that lets overlapping avatars read as separate. An agent stays a
 * disc with its mark — a stamp would hide which product it is.
 */
export function Avatar({
  name,
  uid,
  color,
  drawingColor,
  agent,
  size = 'lg',
  stacked,
  dim,
  title,
  onMouseEnter,
  onClick,
  style,
}: {
  name: string;
  /** Their stable client id (`uid`, `authorId`): picks the face. Omitted, the name is looked up in the room. */
  uid?: string;
  /** The person's assigned colour — the stamp fill and the ring. */
  color: string;
  /** What this person is drawing with right now, as a dot in the corner. Omitted, or equal to `color`, no dot: identity never restates itself. */
  drawingColor?: string;
  /** An agent's id: drawn as its app icon — a disc in `color` with the white mark — instead of a stamp. */
  agent?: string;
  size?: keyof typeof SIZES;
  stacked?: boolean;
  /** Present but idle (no live cursor). The ring fades and the stamp holds still. */
  dim?: boolean;
  title?: string;
  onMouseEnter?: () => void;
  onClick?: () => void;
  style?: Record<string, string | number>;
}) {
  const box = SIZES[size];
  // Idle is a colour step, never element opacity: in an overlapping stack a
  // translucent avatar shows the one behind it straight through itself. Mixing
  // toward the fill keeps every disc opaque.
  const edge = dim ? `color-mix(in oklab, ${color} 40%, var(--ds-gray-100))` : color;
  // An idle agent drops back to the neutral disc: white on a washed-out brand tint has no contrast.
  const filled = agent && !dim;
  const ring = stacked ? `0 0 0 1.5px ${edge}, 0 0 0 3px var(--ds-background-100)` : `0 0 0 1.5px ${edge}`;
  // Per-instance clip-path ids: the stamp's own id hashes the name, so equal names would collide.
  const faceId = useId().replaceAll(':', '');
  // Avatars re-render on every presence tick; only these inputs change the face.
  const face = faceOf({ uid, name });
  if (!agent) loadStamps();
  const render = agent ? null : renderStamp.value;
  const markup = useMemo(
    () =>
      !render
        ? ''
        : render({
            name,
            face,
            size: box,
            shape: 'circle',
            colors: [color],
            motion: dim ? 'off' : 'auto',
            idPrefix: faceId,
          }),
    [render, name, face, box, color, dim, faceId],
  );
  // The drawing colour rides as a dot, never the fill: two people drawing in
  // step still read as themselves, and the stamp stays the person's own.
  const dot = drawingColor && drawingColor.toLowerCase() !== color.toLowerCase() ? drawingColor : null;
  const dotSize = Math.round(box * 0.36);
  // Inset far enough that the dot sits whole inside the disc the overflow clips.
  const dotInset = box * 0.11;
  const label = title ?? (agent ? agentLabel(agent) : dot ? `${name}, drawing in ${colorName(dot)}` : name);
  return (
    <div
      class={cn(
        'ml-avatar relative rounded-full grid place-items-center shrink-0 select-none overflow-hidden',
        filled ? 'text-white' : ['bg-(--ds-gray-100)', dim ? 'text-(--ds-gray-700)' : 'text-(--ds-gray-1000)'],
        onClick && !dim ? 'cursor-pointer' : 'cursor-default',
        'transition-[color,box-shadow] duration-ml-base',
      )}
      style={{
        width: box,
        height: box,
        boxShadow: ring,
        background: filled ? color : undefined,
        ...style,
      }}
      title={label}
      onMouseEnter={onMouseEnter}
      onClick={onClick}
    >
      {agent ? <AgentMark id={agent} size={Math.round(box * 0.55)} /> : markup && <Stamp markup={markup} />}
      {dot && (
        <span
          aria-hidden="true"
          data-drawing-color={dot}
          class="absolute rounded-full transition-[background-color] duration-ml-base"
          style={{
            width: dotSize,
            height: dotSize,
            right: dotInset,
            bottom: dotInset,
            backgroundColor: dot,
            boxShadow: '0 0 0 1.5px var(--ds-background-100)',
          }}
        />
      )}
    </div>
  );
}
