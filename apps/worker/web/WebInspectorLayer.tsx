import { type HoverState, InspectorOverlay } from '@ext/components/InspectorLayer';
import { injectCrosshairCursor } from '@ext/lib/dom';
import { altWheelWalker, stepHover } from '@ext/lib/hover-walk';
import { getSelector, type SelectedInfo, snapshotElement } from '@ext/lib/selector';
import { activeTool } from '@ext/lib/tool-state';
import { useComputed, useSignal, useSignalEffect } from '@preact/signals';
import { createPortal } from 'preact/compat';
import { useCallback, useRef } from 'preact/hooks';
import { capture } from './analytics';
import { isElementNode, rectsEqual, toViewportRect, useIframeOverlay, useIframeRectSync } from './iframeOverlay';

export function WebInspectorLayer({ frameRef }: { frameRef: { current: HTMLIFrameElement | null } }) {
  const selected = useSignal<SelectedInfo | null>(null);
  // Boolean projection so rect writes don't retrigger the rect-sync effect setup.
  const hasSelected = useComputed(() => selected.value !== null);
  const hover = useSignal<HoverState | null>(null);
  const selectedSelectorRef = useRef<string | null>(null);
  const selectedElRef = useRef<Element | null>(null);
  const selectorTimer = useRef(0);
  const lastEl = useRef<Element | null>(null);
  // The element under the pointer; a widened hover is derived from it.
  const origin = useRef<Element | null>(null);
  const climbed = useRef<Element[]>([]);

  const clearHover = useCallback(() => {
    hover.value = null;
    lastEl.current = null;
    origin.current = null;
    clearTimeout(selectorTimer.current);
  }, [hover]);

  useIframeOverlay(frameRef, ({ win, doc, frame }) => {
    const showHover = (el: Element) => {
      lastEl.current = el;
      const rect = toViewportRect(frame, el);
      hover.value = { el, rect, selector: null, component: null };

      clearTimeout(selectorTimer.current);
      selectorTimer.current = window.setTimeout(() => {
        if (lastEl.current !== el) return;
        hover.value = { el, rect, selector: getSelector(el), component: null };
      }, 80);
    };

    const onMove = (e: MouseEvent) => {
      if (activeTool.value !== 'inspect') return;
      if (selectedElRef.current) return;
      const el = isElementNode(e.target) ? e.target : null;
      if (!el || el === doc.documentElement || el === doc.body) {
        hover.value = null;
        origin.current = null;
        return;
      }
      if (el === origin.current) return;
      origin.current = el;
      climbed.current = [];
      showHover(el);
    };

    const onWheel = altWheelWalker({
      active: () => activeTool.value === 'inspect' && !selectedElRef.current && hover.peek() !== null,
      step: (dir) => {
        const cur = hover.peek();
        const next = cur && stepHover({ el: cur.el, stack: climbed.current, dir });
        if (!next) return;
        climbed.current = next.stack;
        showHover(next.el);
      },
    });

    const onClick = (e: MouseEvent) => {
      if (activeTool.value !== 'inspect') return;
      const el = isElementNode(e.target) ? e.target : null;
      if (!el || el === doc.documentElement || el === doc.body) return;
      e.preventDefault();
      e.stopPropagation();
      // A widened hover is what the user is looking at, so it is what the click commits.
      const target = el === origin.current ? (hover.peek()?.el ?? el) : el;
      clearHover();
      const selector = getSelector(target);
      const rect = toViewportRect(frame, target);
      selectedSelectorRef.current = selector;
      selectedElRef.current = target;
      capture('inspector_element_picked');
      selected.value = snapshotElement(target, selector, rect);
    };

    win.addEventListener('mousemove', onMove, true);
    win.addEventListener('click', onClick, true);
    win.addEventListener('wheel', onWheel, { capture: true, passive: false });
    return () => {
      try {
        win.removeEventListener('mousemove', onMove, true);
        win.removeEventListener('click', onClick, true);
        win.removeEventListener('wheel', onWheel, true);
      } catch {
        /* iframe may have navigated */
      }
    };
  });

  useSignalEffect(() => {
    if (activeTool.value === 'inspect') return;
    clearHover();
    selected.value = null;
  });

  // Clear element refs when selection closes so onMove resumes hovering.
  useSignalEffect(() => {
    if (selected.value) return;
    selectedSelectorRef.current = null;
    selectedElRef.current = null;
  });

  const refresh = () => {
    const frame = frameRef.current;
    if (!frame) return;
    let el = selectedElRef.current;
    if (el && !el.isConnected) {
      const doc = frame.contentDocument;
      const sel = selectedSelectorRef.current;
      el = doc && sel ? (doc.querySelector(sel) ?? null) : null;
      selectedElRef.current = el;
    }
    if (!el) {
      selected.value = null;
      return;
    }
    const rect = toViewportRect(frame, el);
    const cur = selected.peek();
    if (!cur) return;
    if (rectsEqual(rect, cur.rect)) return;
    selected.value = { ...cur, rect };
  };

  useIframeRectSync(() => hasSelected.value, refresh);

  useSignalEffect(() => {
    if (activeTool.value !== 'inspect') return;
    return injectCrosshairCursor(frameRef.current?.contentDocument);
  });

  if (activeTool.value !== 'inspect') return null;

  return createPortal(
    <InspectorOverlay
      hover={hover.value}
      selected={selected.value}
      el={selectedElRef.current}
      onClose={() => {
        selected.value = null;
      }}
      onStyleChange={refresh}
    />,
    document.body,
  );
}
