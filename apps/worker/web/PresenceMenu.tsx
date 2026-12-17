import { Popover } from '@base-ui/react/popover';
import { Avatar } from '@ext/components/Avatar';
import { AvatarGroup, type AvatarGroupItem } from '@ext/components/AvatarGroup';
import { geist } from '@ext/lib/geist';
import { glass } from '@ext/lib/glass';
import { localUser } from '@ext/lib/identity';
import { portalContainer } from '@ext/lib/portal';
import { departedPeers, peers } from '@ext/lib/presence';
import type { Peer } from '@ext/lib/types';
import { agentLabel, isAgentPeer } from '@marklayer/types/agents';
import { cn } from '@marklayer/ui/cn';
import { useState } from 'preact/hooks';
import { capture } from './analytics';
import { timeAgo } from './timeAgo';
import { follow, followingPeer, onFollowScroll, setPresenting } from './ui-state';

// The stack in the bar shows this many before the overflow slot takes over.
const MAX_VISIBLE_PEERS = 3;

/**
 * What one peer is doing, in the terms that peer's data can actually support.
 *
 * An agent never sends a cursor, so its `lastSeen` only ever records the moment
 * it joined — reading that back as "idle 40 minutes" would be a lie about a
 * process that is connected and working. Presence in the list is the whole
 * signal there; for people, a live cursor is.
 */
function status(peer: Peer): string {
  if (isAgentPeer(peer.id)) return 'connected';
  return peer.cursor ? 'active now' : timeAgo(peer.lastSeen);
}

function Row({
  name,
  uid,
  color,
  agent,
  note,
  dim,
  onFollow,
  followLabel,
}: {
  /** Identity only — feeds the avatar's stamp, so it must stay a bare name. */
  name: string;
  uid?: string;
  color: string;
  agent?: boolean;
  /** A quiet word after the name, in the same line: "(you)", "active now", "left 5 minutes ago". */
  note?: string;
  dim?: boolean;
  /** Follow toggle, set only for a peer with a live cursor to scroll to. */
  onFollow?: () => void;
  followLabel?: string;
}) {
  const shown = agent ? agentLabel(name) : name;
  const body = (
    <>
      <Avatar name={name} uid={uid} color={color} size="lg" dim={dim} agent={agent ? name : undefined} />
      <span class="min-w-0 flex-1 truncate">
        <span class={cn('text-ui-lg font-medium tracking-ui', dim ? 'text-(--ds-gray-900)' : 'text-(--ds-gray-1000)')}>
          {shown}
        </span>
        {note && <span class="ml-bond text-meta font-normal text-(--ds-gray-900)">{` ${note}`}</span>}
      </span>
    </>
  );
  if (!onFollow) return <div class="flex items-center gap-item px-panel py-bond">{body}</div>;
  return (
    <button
      type="button"
      title={followLabel}
      onClick={onFollow}
      class={cn(
        'flex w-full cursor-pointer appearance-none items-center gap-item border-none bg-transparent px-panel py-bond',
        'text-left outline-none transition-colors duration-ml-fast',
        'hover:bg-(--ds-gray-alpha-100) focus-visible:bg-(--ds-gray-alpha-100)',
      )}
    >
      {body}
    </button>
  );
}

/**
 * Who is in the room, and who just was. The peer stack in the bar is the
 * control — it already shows the people, so it opens the list of them instead
 * of a second readout counting them. Peers first, then you, mirroring the
 * stack beside your own name; a peer with a live cursor can be followed from
 * their row, which is where the click on a stack avatar used to go.
 */
export function PresenceMenu() {
  const [open, setOpen] = useState(false);
  const here = [...peers.value.values()];
  const gone = departedPeers.value;

  // Alone, with nobody having left either: the list would say only what the
  // stack's absence already does, so there is no control to show.
  if (here.length === 0 && gone.length === 0) return null;

  const toggleFollow = (peer: Peer) => () => {
    if (followingPeer.value === peer.id) {
      follow(null);
      return;
    }
    if (!peer.cursor) return;
    capture('peer_followed', { agent: isAgentPeer(peer.id) });
    setPresenting(false);
    follow(peer.id);
    onFollowScroll.value?.(peer.cursor.y);
    // The scroll this starts happens on the canvas behind the popover.
    setOpen(false);
  };

  // With nobody live the stack falls back to who just left, so the list stays
  // reachable in the minutes after the last peer goes.
  const stack: AvatarGroupItem[] = here.length
    ? here.map((p) => {
        const agent = isAgentPeer(p.id);
        return {
          key: p.id,
          name: p.name,
          uid: p.uid,
          color: p.color,
          agent: agent ? p.name : undefined,
          dim: !agent && p.cursor == null,
        };
      })
    : gone.map((p) => ({
        key: p.id,
        name: p.name,
        color: p.color,
        agent: isAgentPeer(p.id) ? p.name : undefined,
        dim: true,
      }));

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next: boolean) => {
        setOpen(next);
        if (next) capture('panel_toggled', { panel: 'presence', open: true });
      }}
    >
      <Popover.Trigger
        aria-label="Who is in this room"
        className={cn(
          'flex h-8 shrink-0 cursor-pointer appearance-none items-center rounded-lg border-none bg-transparent px-bond',
          'outline-none transition-colors duration-ml-fast hover:bg-(--ds-gray-alpha-100)',
          'data-popup-open:bg-(--ds-gray-alpha-100)',
          'focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-(--ds-focus-color)',
        )}
      >
        <AvatarGroup items={stack} max={MAX_VISIBLE_PEERS} />
      </Popover.Trigger>
      <Popover.Portal container={portalContainer.value ?? undefined}>
        <Popover.Positioner
          positionMethod="fixed"
          side="bottom"
          align="end"
          sideOffset={6}
          collisionPadding={8}
          className="z-2147483647 outline-none"
        >
          <Popover.Popup className={cn(geist.surface, glass.font, 'w-70 overflow-hidden py-item outline-none')}>
            {here.map((peer) => {
              const agent = isAgentPeer(peer.id);
              const label = agent ? agentLabel(peer.name) : peer.name;
              return (
                <Row
                  key={peer.id}
                  name={peer.name}
                  uid={peer.uid}
                  color={peer.color}
                  agent={agent}
                  note={status(peer)}
                  onFollow={peer.cursor ? toggleFollow(peer) : undefined}
                  followLabel={
                    peer.cursor
                      ? followingPeer.value === peer.id
                        ? `Stop following ${label}`
                        : `Follow ${label}`
                      : undefined
                  }
                />
              );
            })}
            <Row name={localUser.name} uid={localUser.id} color={localUser.color} note="(you)" />
            {gone.length > 0 && (
              <>
                <div class={cn(geist.divider, 'my-item')} />
                <div class={cn(geist.sectionLabel, 'px-panel pb-bond')}>Recently left</div>
                {gone.map((peer) => (
                  <Row
                    key={peer.id}
                    name={peer.name}
                    color={peer.color}
                    agent={isAgentPeer(peer.id)}
                    note={`left ${timeAgo(peer.leftAt)}`}
                    dim
                  />
                ))}
              </>
            )}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
