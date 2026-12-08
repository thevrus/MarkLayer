import { animationsFrozen } from '@ext/lib/freeze';
import { bumpAnchorGeneration } from '@ext/lib/host-mutations';
import { onCursorMove } from '@ext/lib/presence';
import { emitRipple } from '@ext/lib/realtime';
import { activeTool, panScrollBy } from '@ext/lib/tool-state';
import { useSignalEffect } from '@preact/signals';
import { useRef } from 'preact/hooks';
import {
  AGENT_COMMAND,
  type AgentCommand,
  FRAME_MESSAGE,
  type FrameMessage,
  onFrameMessage,
  proxyFrameOrigin,
  tellFrameAgent,
} from '../../shared/frame-protocol';
import { followingPeer, onFollowScroll, presenting } from '../ui-state';
import { cssScale, iframeMutationTick, iframeScrollY, isStillFrame } from '../viewer-state';

/** Quiet time after which a programmatic scroll counts as finished. */
const SCROLL_SETTLE_MS = 150;

type AgentMessage<T extends FrameMessage['type']> = Extract<FrameMessage, { type: T }>;

/** Everything the viewer hears from, and asks of, the framed page's agent: scroll, follow, cursor, mutations, freeze. */
export function useFrameSession({ frameRef }: { frameRef: { current: HTMLIFrameElement | null } }) {
  const tell = (command: AgentCommand) => tellFrameAgent({ frame: frameRef.current, command });

  // The settings panel's freeze only reaches the host document, so it is re-applied inside the
  // frame too, and again on each page's `complete` since navigating swaps the document.
  useSignalEffect(() => {
    const on = animationsFrozen.value;
    tell({ type: AGENT_COMMAND.freeze, on });
  });

  const programmaticScroll = useRef(false);
  /** Clears `programmaticScroll` once scrolling has actually stopped, not on a fixed timer. */
  const scrollSettle = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Last cursor X inside the frame, so a presenter's scroll-only update keeps a sane X. */
  const lastCursorX = useRef(0);

  const breakFollow = () => {
    if (followingPeer.value) followingPeer.value = null;
  };

  const onScroll = ({ y, innerHeight }: AgentMessage<typeof FRAME_MESSAGE.agentScroll>) => {
    iframeScrollY.value = y;
    // Break follow mode on user-initiated scroll. The programmatic flag is
    // held open until scrolling actually stops rather than for a fixed
    // window: a smooth scroll across a long page outlives any timer started
    // when it began, and the late events would read as the user taking over
    // and break the follow that caused them.
    if (programmaticScroll.current) {
      if (scrollSettle.current) clearTimeout(scrollSettle.current);
      scrollSettle.current = setTimeout(() => {
        programmaticScroll.current = false;
        scrollSettle.current = null;
      }, SCROLL_SETTLE_MS);
    } else {
      breakFollow();
    }
    // Followers ride the presenter's cursor Y, and the cursor only emits on
    // mousemove — so a presenter who scrolls without moving the mouse would
    // move nobody. Emit the viewport centre instead, which is where
    // `onFollowScroll` lands them, so the two viewports show the same content.
    if (presenting.value) onCursorMove.value?.(lastCursorX.current, y + innerHeight / 2, activeTool.value);
  };

  const onPointer = ({ kind, clientX, clientY, scrollY, button }: AgentMessage<typeof FRAME_MESSAGE.agentPointer>) => {
    if (kind === 'move') {
      // Peers see the cursor even when the navigate tool leaves the page on top.
      lastCursorX.current = clientX;
      onCursorMove.value?.(clientX, clientY + scrollY, activeTool.value);
      return;
    }
    breakFollow();
    if (kind === 'down' && button === 0) emitRipple.value?.(clientX, clientY + scrollY);
  };

  useSignalEffect(() =>
    onFrameMessage({
      frames: () => [frameRef.current],
      origin: proxyFrameOrigin(),
      handler: ({ message }) => {
        switch (message.type) {
          case FRAME_MESSAGE.agentState:
            // Each state is a page that may not have heard the room's settings yet; `still` is idempotent.
            if (isStillFrame.peek()) tell({ type: AGENT_COMMAND.still });
            if (message.readyState === 'complete' && animationsFrozen.peek())
              tell({ type: AGENT_COMMAND.freeze, on: true });
            break;
          case FRAME_MESSAGE.agentScroll:
            onScroll(message);
            break;
          case FRAME_MESSAGE.agentPointer:
            onPointer(message);
            break;
          case FRAME_MESSAGE.agentMutation:
            // Element-anchored marks re-resolve their selectors against the new layout.
            bumpAnchorGeneration();
            iframeMutationTick.value++;
            break;
        }
      },
    }),
  );

  useSignalEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    // Hand tool: the framed page is its own scroller, and it sits behind a CSS
    // scale, so a screen-space drag delta has to be divided back out.
    panScrollBy.value = (dx: number, dy: number) => {
      const s = cssScale.peek() || 1;
      tell({ type: AGENT_COMMAND.scrollBy, dx: dx / s, dy: dy / s });
    };
    // The flag is cleared by the scroll handler once the events stop, so a
    // scroll of any length stays recognised as ours for its whole duration.
    onFollowScroll.value = (y: number) => {
      programmaticScroll.current = true;
      if (scrollSettle.current) clearTimeout(scrollSettle.current);
      // The frame's box is its viewport, so its height is the page's `innerHeight` without asking.
      tell({ type: AGENT_COMMAND.scrollTo, top: Math.max(0, y - frame.clientHeight / 2), smooth: true });
    };
    return () => {
      onFollowScroll.value = null;
      panScrollBy.value = null;
      if (scrollSettle.current) clearTimeout(scrollSettle.current);
    };
  });
}
