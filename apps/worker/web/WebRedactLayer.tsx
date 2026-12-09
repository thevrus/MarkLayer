import { MIN_REDACT_PX, redactMenuItems } from '@ext/components/RedactLayer';
import { type AreaRect, dragRect } from '@ext/lib/area-rect';
import { openContextMenu } from '@ext/lib/context-menu';
import { injectDragSurface } from '@ext/lib/dom';
import { redactDocBox, redactOpFrom } from '@ext/lib/redact';
import { scrollOffset } from '@ext/lib/scroller';
import { activeTool } from '@ext/lib/tool-state';
import type { RedactOp } from '@ext/lib/types';
import { REDACT_FILL } from '@marklayer/types/ops';
import { useSignal, useSignalEffect } from '@preact/signals';
import { createPortal } from 'preact/compat';
import { capture } from './analytics';
import { placeRedaction } from './anchor-jobs';
import { capturePageAnchor, resolvePageAnchor } from './docAnchor';
import { captureAnchors, frameViewport, isElementNode, sameOriginWindow, useIframeOverlay } from './iframeOverlay';
import { type Placed, placeOnPage } from './redactions';
import { viewerLink } from './viewer/viewerLink';
import { cssScale, iframeScrollY, pushDeviceOp } from './viewer-state';

/** Places a redaction against a document read directly: the export path, until it too goes through the agent. */
export function placeInFrame(doc: Document | null | undefined): (op: RedactOp) => Placed {
  return (op) => {
    if (op.pdf && doc) {
      return placeOnPage({
        op,
        resolve: (anchor) => resolvePageAnchor({ doc, anchor }),
        frameWidth: doc.defaultView?.innerWidth ?? 0,
      });
    }
    return redactDocBox({ op, ctx: doc ? { doc, win: doc.defaultView ?? undefined } : undefined });
  };
}

/** A saved redaction over the framed page, positioned like `WebAreaShape`. */
export function WebRedactShape({ op, scrollY }: { op: RedactOp; scrollY: number }) {
  const box = placeRedaction({
    op,
    resolved: viewerLink.resolved.value,
    frameWidth: viewerLink.viewport.value?.width ?? 0,
  });
  return (
    <div
      class="absolute pointer-events-auto"
      style={{ left: box.x, top: box.y - scrollY, width: box.width, height: box.height, background: REDACT_FILL }}
      onContextMenu={(e) => openContextMenu(e, redactMenuItems(op))}
    />
  );
}

const docPoint = (win: Window, e: PointerEvent) => {
  const o = scrollOffset(win);
  return { x: e.clientX + o.x, y: e.clientY + o.y };
};

/** The drag that draws a redaction on the framed page. No note to write, so it commits on release. */
export function WebRedactLayer({ frameRef }: { frameRef: { current: HTMLIFrameElement | null } }) {
  const start = useSignal<{ x: number; y: number } | null>(null);
  const cur = useSignal<{ x: number; y: number } | null>(null);

  useIframeOverlay(frameRef, ({ win, doc }) => {
    const onPointerDown = (e: PointerEvent) => {
      if (activeTool.value !== 'redact' || e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      start.value = docPoint(win, e);
      cur.value = start.value;
      const target = isElementNode(e.target) ? e.target : doc.documentElement;
      try {
        target.setPointerCapture?.(e.pointerId);
      } catch {
        /* capture is best-effort */
      }
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!start.value) return;
      e.preventDefault();
      cur.value = docPoint(win, e);
    };
    const onPointerUp = (e: PointerEvent) => {
      const s = start.value;
      if (!s) return;
      e.preventDefault();
      e.stopPropagation();
      const end = docPoint(win, e);
      start.value = null;
      cur.value = null;
      const r = dragRect({ sx: s.x, sy: s.y, px: end.x, py: end.y, shift: e.shiftKey, alt: e.altKey });
      if (r.w < MIN_REDACT_PX || r.h < MIN_REDACT_PX) return;
      const { target, pdf } = captureAnchors({
        frame: frameRef.current,
        x: r.x + r.w / 2,
        y: r.y + r.h / 2,
        anchor: { x: r.x, y: r.y },
      });
      // Both corners, so a document box is placed by its page wherever it is viewed, never by a guessed scale.
      const pdfEnd = pdf ? capturePageAnchor({ frame: frameRef.current, x: r.x + r.w, y: r.y + r.h }) : undefined;
      pushDeviceOp(redactOpFrom({ rect: r, target, pdf, pdfEnd, captureViewport: frameViewport() }));
      capture('redact_committed', { width: Math.round(r.w), height: Math.round(r.h) });
    };
    const onClick = (e: MouseEvent) => {
      if (activeTool.value !== 'redact') return;
      e.preventDefault();
      e.stopPropagation();
    };
    win.addEventListener('pointerdown', onPointerDown, true);
    win.addEventListener('pointermove', onPointerMove, true);
    win.addEventListener('pointerup', onPointerUp, true);
    win.addEventListener('pointercancel', onPointerUp, true);
    win.addEventListener('click', onClick, true);
    return () => {
      try {
        win.removeEventListener('pointerdown', onPointerDown, true);
        win.removeEventListener('pointermove', onPointerMove, true);
        win.removeEventListener('pointerup', onPointerUp, true);
        win.removeEventListener('pointercancel', onPointerUp, true);
        win.removeEventListener('click', onClick, true);
      } catch {
        /* iframe may have navigated cross-origin */
      }
    };
  });

  useSignalEffect(() => {
    if (activeTool.value !== 'redact') return;
    return injectDragSurface(frameRef.current?.contentDocument);
  });

  iframeScrollY.value;
  const s = start.value;
  const c = cur.value;
  const frame = frameRef.current;
  if (activeTool.value !== 'redact' || !s || !c || !frame) return null;

  const r: AreaRect = dragRect({ sx: s.x, sy: s.y, px: c.x, py: c.y, shift: false, alt: false });
  const fr = frame.getBoundingClientRect();
  const win = sameOriginWindow(frame);
  const { x: sx, y: sy } = win ? scrollOffset(win) : { x: 0, y: iframeScrollY.value };
  const k = cssScale.value;
  return createPortal(
    <div
      class="fixed pointer-events-none z-2147483646"
      style={{
        left: fr.left + (r.x - sx) * k,
        top: fr.top + (r.y - sy) * k,
        width: r.w * k,
        height: r.h * k,
        background: REDACT_FILL,
      }}
    />,
    document.body,
  );
}
