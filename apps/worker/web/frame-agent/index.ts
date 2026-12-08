import { freezeDom, thawDom } from '@ext/lib/freeze-dom';
import { findPageScroller, notePageScroller, scrollOffset, scrollPageBy, scrollPageTo } from '@ext/lib/scroller';
import { AGENT_COMMAND, FRAME_MESSAGE } from '../../shared/frame-names';
import type { AgentCommand, FrameMessage } from '../../shared/frame-protocol';
import { listenForCommands } from './commands';

const STILL_STYLE_ID = 'ml-still';

/**
 * The viewer's hands inside the framed page: it reports load state, scroll, pointer and
 * mutations, and carries out freeze, still, scroll and reload, all over `postMessage`, so the
 * viewer never has to touch this document and keeps working once the page has its own origin.
 */
export function startFrameAgent({ appOrigin }: { appOrigin: string }): void {
  if (window.parent === window) return;
  const doc = document;
  const post = (message: FrameMessage) => window.parent.postMessage(message, appOrigin);

  /** Once per frame at most: a pointer or a scroll can fire far more often than anything can paint. */
  const coalesce = (send: () => void) => {
    let pending = 0;
    return () => {
      if (pending) return;
      pending = requestAnimationFrame(() => {
        pending = 0;
        send();
      });
    };
  };

  const docId = Math.random().toString(36).slice(2);
  const hasBody = () => (doc.body?.childElementCount ?? 0) > 0;
  let reportedBody = false;
  const sendState = () => {
    reportedBody = hasBody();
    post({
      type: FRAME_MESSAGE.agentState,
      doc: docId,
      readyState: doc.readyState,
      hasBody: reportedBody,
      isDocument: doc.documentElement?.dataset.doc === '1',
    });
  };
  doc.addEventListener('readystatechange', () => {
    findPageScroller(doc);
    sendState();
  });

  // From parse on: a parser-blocking script can pin `readyState` at 'loading' for good, and the
  // viewer still needs to hear that the body filled in.
  const flushMutation = coalesce(() => {
    post({ type: FRAME_MESSAGE.agentMutation });
    if (!reportedBody && hasBody()) sendState();
  });
  new MutationObserver(flushMutation).observe(doc, { subtree: true, childList: true, attributes: true });

  const sendScroll = coalesce(() => {
    const { x, y } = scrollOffset(window);
    post({ type: FRAME_MESSAGE.agentScroll, x, y, innerHeight: window.innerHeight });
  });
  // Capture: a page that scrolls an inner container fires `scroll` there, and it never bubbles.
  window.addEventListener(
    'scroll',
    (e) => {
      notePageScroller(doc, e.target);
      sendScroll();
    },
    { capture: true, passive: true },
  );

  const sendPointer = (kind: 'move' | 'down' | 'wheel', e: MouseEvent) =>
    post({
      type: FRAME_MESSAGE.agentPointer,
      kind,
      clientX: e.clientX,
      clientY: e.clientY,
      scrollY: scrollOffset(window).y,
      button: e.button,
    });
  let lastMove: MouseEvent | null = null;
  const sendMove = coalesce(() => lastMove && sendPointer('move', lastMove));
  let lastWheel: MouseEvent | null = null;
  const sendWheel = coalesce(() => lastWheel && sendPointer('wheel', lastWheel));
  window.addEventListener('mousemove', (e) => {
    lastMove = e;
    sendMove();
  });
  window.addEventListener(
    'wheel',
    (e) => {
      lastWheel = e;
      sendWheel();
    },
    { passive: true },
  );
  window.addEventListener('mousedown', (e) => sendPointer('down', e));

  listenForCommands({ win: window, appOrigin, run: (command) => obey({ command, doc }) });
  sendState();
}

function obey({ command, doc }: { command: AgentCommand; doc: Document }): void {
  switch (command.type) {
    case AGENT_COMMAND.freeze:
      if (command.on) freezeDom({ doc });
      else thawDom(doc);
      break;
    case AGENT_COMMAND.still: {
      // Stops the page scrolling, so a wheel over the landing's demo chains to the landing.
      if (doc.getElementById(STILL_STYLE_ID)) break;
      const style = doc.createElement('style');
      style.id = STILL_STYLE_ID;
      style.textContent = 'html,body{overflow:hidden !important}';
      (doc.head ?? doc.documentElement).appendChild(style);
      break;
    }
    case AGENT_COMMAND.scrollBy:
      scrollPageBy(window, command.dx, command.dy);
      break;
    case AGENT_COMMAND.scrollTo:
      scrollPageTo(window, { top: command.top, behavior: command.smooth ? 'smooth' : 'auto' });
      break;
    case AGENT_COMMAND.reload:
      location.reload();
      break;
  }
}
