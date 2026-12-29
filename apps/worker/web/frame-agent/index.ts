import { freezeDom, thawDom } from '@ext/lib/freeze-dom';
import {
  findPageScroller,
  notePageScroller,
  scrollOffset,
  scrollPageBy,
  scrollPageTo,
  watchFrameScrolls,
} from '@ext/lib/scroller';
import { AGENT_COMMAND, FRAME_MESSAGE } from '../../shared/frame-names';
import type { AgentCommand, FrameMessage } from '../../shared/frame-protocol';
import { anchorKeeper, resolveJob } from './anchors';
import { checkPage } from './check';
import { listenForCommands, parseAgentCommand } from './commands';

const STILL_STYLE_ID = 'ml-still';
const NO_SCROLLBARS_STYLE_ID = 'ml-no-scrollbars';

/**
 * The viewer's hands inside the framed page: it reports load state, scroll, pointer and
 * mutations, and carries out freeze, still, scroll and anchors, all over `postMessage`, so the
 * viewer never has to touch this document and keeps working once the page has its own origin.
 * Returns the id it stamps on this document's messages, or null when nothing frames the page.
 */
export function startFrameAgent({ appOrigin }: { appOrigin: string }): string | null {
  if (window.parent === window) return null;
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
  const body = () => hasBody(doc);
  let reportedBody = false;
  const sendState = () => {
    reportedBody = body();
    post({
      type: FRAME_MESSAGE.agentState,
      doc: docId,
      readyState: doc.readyState,
      hasBody: reportedBody,
      isDocument: doc.documentElement?.dataset.doc === '1',
      scrollY: scrollOffset(window).y,
    });
  };
  const anchors = anchorKeeper({ doc, docId, post });
  const relayout = coalesce(anchors.relayout);
  const replace = coalesce(anchors.push);
  doc.addEventListener('readystatechange', () => {
    findPageScroller(doc);
    sendState();
    relayout();
  });
  window.addEventListener('load', relayout);
  window.addEventListener('resize', relayout);
  // A reflow with no mutation behind it (a late font, an image's intrinsic size) moves anchors too.
  new ResizeObserver(relayout).observe(doc.documentElement);

  // From parse on: a parser-blocking script can pin `readyState` at 'loading' for good, and the
  // viewer still needs to hear that the body filled in.
  const flushMutation = coalesce(() => {
    relayout();
    if (!reportedBody && body()) sendState();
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
      replace();
    },
    { capture: true, passive: true },
  );
  watchFrameScrolls({
    doc,
    onScroll: () => {
      sendScroll();
      replace();
    },
  });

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

  listenForCommands({
    win: window,
    appOrigin,
    parse: parseAgentCommand,
    run: (command) => obey({ command, doc, docId, anchors, post }),
  });
  sendState();
  return docId;
}

/** A body holding elements or mere text (`<body>OK</body>`): either is a page worth revealing. */
export function hasBody(doc: Document): boolean {
  const body = doc.body;
  if (!body) return false;
  return body.childElementCount > 0 || (body.textContent ?? '').trim().length > 0;
}

function addStyle({ doc, id, css }: { doc: Document; id: string; css: string }): void {
  if (doc.getElementById(id)) return;
  const style = doc.createElement('style');
  style.id = id;
  style.textContent = css;
  (doc.head ?? doc.documentElement).appendChild(style);
}

function obey({
  command,
  doc,
  docId,
  anchors,
  post,
}: {
  command: AgentCommand;
  doc: Document;
  docId: string;
  anchors: ReturnType<typeof anchorKeeper>;
  post: (message: FrameMessage) => void;
}): void {
  switch (command.type) {
    case AGENT_COMMAND.freeze:
      if (command.on) freezeDom({ doc });
      else thawDom(doc);
      break;
    case AGENT_COMMAND.still:
      // Stops the page scrolling, so a wheel over the landing's demo chains to the landing.
      addStyle({ doc, id: STILL_STYLE_ID, css: 'html,body{overflow:hidden !important}' });
      break;
    case AGENT_COMMAND.hideScrollbars:
      // A preview scrolled from outside: still scrollable, just without the bars.
      addStyle({
        doc,
        id: NO_SCROLLBARS_STYLE_ID,
        css: '*{scrollbar-width:none !important}*::-webkit-scrollbar{display:none !important}',
      });
      break;
    case AGENT_COMMAND.scrollBy:
      scrollPageBy(window, command.dx, command.dy);
      break;
    case AGENT_COMMAND.scrollTo:
      scrollPageTo(window, { top: command.top, behavior: command.smooth ? 'smooth' : 'auto' });
      break;
    case AGENT_COMMAND.anchors:
      anchors.setJobs(command.jobs);
      break;
    case AGENT_COMMAND.pick:
      post({ type: FRAME_MESSAGE.picked, req: command.req, doc: docId, ...anchors.pick(command) });
      break;
    case AGENT_COMMAND.resolve:
      post({
        type: FRAME_MESSAGE.resolved,
        req: command.req,
        doc: docId,
        result: resolveJob({ job: command.job, doc }),
      });
      break;
    case AGENT_COMMAND.check:
      post({ type: FRAME_MESSAGE.checked, req: command.req, doc: docId, ...checkPage(doc) });
      break;
  }
}
