import { operations, undoRedoFlash } from '@ext/lib/ops';
import { inView, opBounds, renderOp } from '@ext/lib/renderer';
import { activeTool, isDrawingActive } from '@ext/lib/tool-state';
import { toolPaintsCanvas } from '@ext/lib/tools';
import { untracked, useSignalEffect } from '@preact/signals';
import { useCallback, useRef } from 'preact/hooks';
import { dockedPanelsWidth } from '../DockedPanel';
import { originalWidth } from '../projects';
import {
  cssScale,
  DEVICE_WIDTHS,
  deviceMode,
  iframeScrollY,
  isStillFrame,
  MAX_AUTO_UPSCALE,
  opOnScreen,
  videoOffset,
  viewerZoom,
} from '../viewer-state';
import { fitVideo } from './videoFit';
import { phoneVideoBox } from './videoPlayer';

/** Narrowest space auto-fit will size a device frame into before letting it overflow and scroll. */
const MIN_DEVICE_FIT_WIDTH = 320;

/** Fits the frame and repaints every committed op onto the canvas. */
export function useCanvasPainter({
  canvasRef,
  viewerRef,
  repainted,
}: {
  canvasRef: { current: HTMLCanvasElement | null };
  viewerRef: { current: HTMLDivElement | null };
  /** A stroke in progress has to take the repainted marks as its new background. */
  repainted: () => void;
}) {
  /** What the canvas holds: document px from `top`, reaching `overscan` past the frame above and below. */
  const painted = useRef({ top: 0, overscan: 0 });

  const renderAll = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const viewer = viewerRef.current;
    // Fit against the scroll container, never #viewer itself — #viewer's width
    // is `originalWidth * cssScale`, so measuring it turns auto-fit into a
    // one-way ratchet (shrinks once, never recovers when the window widens).
    // Floored off the fractional rect, not `clientWidth`: a 1339.5px container
    // rounds up to 1340, and a frame sized to fit 1340 overflows it by half a
    // pixel — enough for `overflow-x: auto` to raise a scrollbar.
    const containerW = viewer?.parentElement
      ? Math.floor(viewer.parentElement.getBoundingClientRect().width)
      : window.innerWidth;
    const viewerH = viewer ? viewer.clientHeight : window.innerHeight;
    const dev = deviceMode.value;
    // In a device viewport the panels dock as flex siblings and take real width
    // from the frame, so auto-fit has to size against what is left — measuring
    // the container alone scales the frame under whichever panel is open. The
    // floor keeps a narrow window from fitting the frame down to a sliver; past
    // it the frame keeps its size and the row scrolls.
    const besidePanels = containerW - dockedPanelsWidth();
    const availW = dev === 'desktop' ? besidePanels : Math.max(MIN_DEVICE_FIT_WIDTH, besidePanels);
    const refW = dev === 'desktop' ? originalWidth.value || availW : DEVICE_WIDTHS[dev];
    const z = viewerZoom.value;
    // The landing's embedded room fills a desk as wide as the screen; upscaling a
    // narrower capture there reads as zoomed in, so it only ever fits down.
    const ceiling = isStillFrame.value ? 1 : MAX_AUTO_UPSCALE;
    const box = phoneVideoBox.value;
    const fit =
      box && z === 'auto' && refW && containerW && viewerH
        ? fitVideo({ box, stage: { width: containerW, height: viewerH }, frameWidth: refW, maxScale: ceiling })
        : null;
    const cs = fit ? fit.scale : !refW || !availW ? 1 : z === 'auto' ? Math.min(ceiling, availW / refW) : z;
    const at = videoOffset.peek();
    if (at?.left !== fit?.left || at?.top !== fit?.top) videoOffset.value = fit && { left: fit.left, top: fit.top };
    if (cssScale.value !== cs) cssScale.value = cs;
    const canvasW = refW;
    const frameH = Math.round(viewerH / cs);
    // A frame each way, so a hard fling reveals marks already painted; half that left gaps. None while
    // drawing: script does the scrolling then, and every pointer move copies the whole canvas.
    const drawing = toolPaintsCanvas(activeTool.value) || isDrawingActive.value;
    const overscan = drawing ? 0 : frameH;
    const canvasH = frameH + overscan * 2;
    if (canvas.width !== canvasW) canvas.width = canvasW;
    if (canvas.height !== canvasH) canvas.height = canvasH;
    canvas.style.top = `${-overscan}px`;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvasW, canvasH);
    ctx.save();
    const top = iframeScrollY.peek() - overscan;
    painted.current = { top, overscan };
    ctx.translate(0, -top);
    for (const op of operations.value) {
      if (op.tool === 'comment' || op.tool === 'selection') continue;
      if (!opOnScreen(op)) continue;
      if (!inView(opBounds(op), 0, top, canvasW, canvasH)) continue;
      renderOp(ctx, op, 0, 0);
    }
    ctx.restore();
    repainted();
  }, []);

  useSignalEffect(() => {
    operations.value;
    renderAll();
  });

  // A scroll only slides the canvas along until a quarter of its spare is used up.
  useSignalEffect(() => {
    const scrollY = iframeScrollY.value;
    const { top, overscan } = painted.current;
    const slid = scrollY - overscan - top;
    if (canvasRef.current && Math.abs(slid) < overscan / 4) canvasRef.current.style.top = `${-overscan - slid}px`;
    else untracked(renderAll);
  });

  // A device switch lands before the layout it causes, so refit once the boxes `renderAll` measures settle.
  // The player's controls take their height from a phone's stage the same way.
  useSignalEffect(() => {
    const viewer = viewerRef.current;
    if ((deviceMode.value === 'desktop' && !phoneVideoBox.value) || !viewer) return;
    const observer = new ResizeObserver(() => renderAll());
    observer.observe(viewer);
    if (viewer.parentElement) observer.observe(viewer.parentElement);
    return () => observer.disconnect();
  });

  useSignalEffect(() => {
    const v = undoRedoFlash.value;
    if (v > 0) canvasRef.current?.animate([{ opacity: 0.3 }, { opacity: 1 }], { duration: 400, easing: 'ease-out' });
  });

  useSignalEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const onResize = () => {
      clearTimeout(timer);
      timer = setTimeout(renderAll, 100);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  });

  return renderAll;
}
