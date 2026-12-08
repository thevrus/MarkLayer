import { ingestPageErrors } from '@ext/lib/page-errors';
import { isHostedPagePath } from '@marklayer/brand/links';
import { type Signal, useSignalEffect } from '@preact/signals';
import { type FrameMessage, onFrameMessage, proxyFrameOrigin } from '../../shared/frame-protocol';
import type { Firewall } from '../../shared/proxy-errors';
import { linkTarget } from '../docSource';
import { navigateTo, pageUrl } from '../projects';
import type { RenderFailure } from '../viewerFrame';
import { forwardFrameKey } from './forwardFrameKey';

interface Refusal {
  blockedEgressIp: Signal<string | null>;
  blockedFirewall: Signal<Firewall | null>;
  failRender: (reason: RenderFailure, extra?: Record<string, unknown>) => void;
}

/** The proxy tells "a firewall refused us" from "the origin errored"; only the first gets an address to allowlist. */
function recordRefusal({
  message,
  blockedEgressIp,
  blockedFirewall,
  failRender,
}: Refusal & { message: Extract<FrameMessage, { type: 'ml-blocked' }> }) {
  const failure: RenderFailure = message.reason === 'firewall' ? 'firewall' : 'upstream-error';
  const firewall = failure === 'firewall' ? message.firewall : null;
  blockedEgressIp.value = failure === 'firewall' ? message.ip : null;
  blockedFirewall.value = firewall;
  failRender(failure, { block_reason: message.reason, status: message.status, firewall });
}

interface Bridge extends Refusal {
  frameRef: { current: { contentWindow: object | null } | null };
  frameReady: () => void;
}

/**
 * Whether the frame left the room's page on its own, by a script's `location` or a form. The first
 * `ml-ready` for a room is its page as rendered; a later, different one needs a room of its own.
 */
function navigationWatch() {
  let seen: { room: string; at: string } | null = null;
  return ({ room, at }: { room: string; at: string }): boolean => {
    if (seen?.room !== room) {
      seen = { room, at };
      return false;
    }
    const moved = seen.at !== at;
    seen.at = at;
    return moved;
  };
}

/** What the framed page says to the viewer, which `onFrameMessage` takes from that page alone. */
export function bindFrameMessages({
  frameRef,
  frameReady,
  host = window,
  origin = globalThis.location?.origin ?? '',
  frameOrigin = proxyFrameOrigin(),
  ...refusal
}: Bridge & {
  host?: Pick<EventTarget, 'addEventListener' | 'removeEventListener' | 'dispatchEvent'>;
  origin?: string;
  frameOrigin?: string;
}) {
  const moved = navigationWatch();
  return onFrameMessage({
    frames: () => [frameRef.current],
    origin: frameOrigin,
    host,
    handler: ({ message }) => {
      switch (message.type) {
        case 'ml-errors':
          ingestPageErrors(message.errors);
          break;
        case 'ml-navigate':
          navigateTo({ url: linkTarget({ url: message.url, origin }), source: 'page_link' });
          break;
        case 'ml-blocked':
          recordRefusal({ message, ...refusal });
          break;
        case 'ml-ready': {
          frameReady();
          // Uploads only: a proxied site's script redirect on load would split one share into a project.
          const room = pageUrl.peek();
          if (!message.url || !isHostedPagePath(room)) break;
          const at = linkTarget({ url: message.url, origin });
          if (moved({ room, at })) navigateTo({ url: at, source: 'page_script' });
          break;
        }
        case 'ml-key':
          forwardFrameKey({ message, host });
          break;
      }
    },
  });
}

export function useFrameMessages(bridge: Bridge) {
  useSignalEffect(() => bindFrameMessages(bridge));
}
