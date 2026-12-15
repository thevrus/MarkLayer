import { peers } from '@ext/lib/presence';
import { toast } from '@ext/lib/toasts';
import { isAgentPeer } from '@marklayer/types/agents';
import type { ServerMsg } from '@marklayer/types/wire';
import { followToPage } from './projects';
import { noteSupportSignal } from './support';
import { followAcross, followingPeer, onFollowScroll } from './ui-state';

const FOLLOW_SCROLL_MS = 200;
const REFOLLOW_WINDOW_MS = 10_000;

/** A followed peer arriving in the room we followed them to: same person, new connection id. */
function refollow(peer: { id: string; uid?: string }) {
  if (!peer.uid || followAcross.value !== peer.uid) return;
  followAcross.value = null;
  followingPeer.value = peer.id;
}

/** What the viewer alone makes of room frames: follow, presenting and the agent signal. One per connection. */
export function viewerRoomMessages(): (msg: ServerMsg) => void {
  let lastFollowScroll = Number.NEGATIVE_INFINITY;

  return (msg) => {
    switch (msg.type) {
      case 'init':
        // An agent in the room means someone wired the MCP server into real work.
        if (msg.peers?.some((p) => isAgentPeer(p.id))) noteSupportSignal('mcp');
        for (const p of msg.peers ?? []) refollow(p);
        break;
      case 'peer_join':
        if (isAgentPeer(msg.peer.id)) noteSupportSignal('mcp');
        refollow(msg.peer);
        break;
      case 'cursor': {
        const now = performance.now();
        if (followingPeer.value !== msg.peerId || now - lastFollowScroll < FOLLOW_SCROLL_MS) break;
        lastFollowScroll = now;
        onFollowScroll.value?.(msg.y);
        break;
      }
      case 'flock': {
        const who = peers.value.get(msg.peerId)?.name || msg.name || 'Someone';
        if (msg.on) {
          followingPeer.value = msg.peerId;
          // Say why the page just moved, or being pulled reads as a bug.
          toast(`${who} is presenting — scroll to break away`, { type: 'info', duration: 4000 });
        } else if (followingPeer.value === msg.peerId) {
          followingPeer.value = null;
          toast(`${who} stopped presenting`, { type: 'info', duration: 2500 });
        }
        break;
      }
      case 'peer_leave':
        if (followingPeer.value === msg.peerId) followingPeer.value = null;
        break;
      case 'moved': {
        if (followingPeer.value !== msg.peerId) break;
        const uid = peers.value.get(msg.peerId)?.uid;
        followingPeer.value = null;
        if (!uid) break;
        followAcross.value = uid;
        const pending = () => followAcross.value === uid;
        void followToPage({ pageId: msg.page, stillWanted: pending }).then((ok) => {
          if (!ok && pending()) followAcross.value = null;
          // A leader who hopped on again, or never arrived, must not be re-followed later out of nowhere.
          else
            setTimeout(() => {
              if (pending()) followAcross.value = null;
            }, REFOLLOW_WINDOW_MS);
        });
        break;
      }
    }
  };
}
