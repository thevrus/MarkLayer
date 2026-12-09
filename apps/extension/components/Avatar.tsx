import { agentLabel } from '@marklayer/types/agents';
import { cn } from '@marklayer/ui/cn';
import { AgentMark } from '../lib/agents';

/** Up to two initials, the most a 24px circle can hold legibly. */
export function initials(name: string): string {
  return name
    .split(' ')
    .map((w) => w[0])
    .join('')
    .slice(0, 2);
}

const SIZES = {
  sm: { box: 16, text: 9 },
  md: { box: 20, text: 10 },
  lg: { box: 24, text: 11 },
} as const;

/**
 * Presence avatar, Geist-style: a neutral circle with ink initials and a
 * hairline — except the hairline is the person's own colour, so identity is
 * carried by the ring rather than by a saturated disc. `stacked` adds the
 * surface-coloured outer ring that lets overlapping avatars read as separate.
 */
export function Avatar({
  name,
  color,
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
  /** The person's assigned colour — becomes the ring. */
  color: string;
  /** An agent's id: drawn as its app icon — a disc in `color` with the white mark — instead of initials. */
  agent?: string;
  size?: keyof typeof SIZES;
  stacked?: boolean;
  /** Present but idle (no live cursor). */
  dim?: boolean;
  title?: string;
  onMouseEnter?: () => void;
  onClick?: () => void;
  style?: Record<string, string | number>;
}) {
  const { box, text } = SIZES[size];
  // Idle is a colour step, never element opacity: in an overlapping stack a
  // translucent avatar shows the one behind it straight through itself. Mixing
  // toward the fill keeps every disc opaque.
  const edge = dim ? `color-mix(in oklab, ${color} 40%, var(--ds-gray-100))` : color;
  // An idle agent drops back to the neutral disc: white on a washed-out brand tint has no contrast.
  const filled = agent && !dim;
  const ring = stacked ? `0 0 0 1.5px ${edge}, 0 0 0 3px var(--ds-background-100)` : `0 0 0 1.5px ${edge}`;
  return (
    <div
      class={cn(
        'ml-avatar rounded-full grid place-items-center shrink-0 select-none',
        // Opaque fill, not the alpha token — same reason as the ring.
        'font-medium tabular-nums',
        filled ? 'text-white' : ['bg-(--ds-gray-100)', dim ? 'text-(--ds-gray-700)' : 'text-(--ds-gray-1000)'],
        onClick && !dim ? 'cursor-pointer' : 'cursor-default',
        'transition-[color,box-shadow] duration-ml-base',
      )}
      style={{
        width: box,
        height: box,
        fontSize: text,
        boxShadow: ring,
        background: filled ? color : undefined,
        ...style,
      }}
      title={title ?? (agent ? agentLabel(agent) : name)}
      onMouseEnter={onMouseEnter}
      onClick={onClick}
    >
      {agent ? <AgentMark id={agent} size={Math.round(box * 0.55)} /> : initials(name)}
    </div>
  );
}
