import { type ComponentChild, render } from 'preact';
import { scrollTick } from './host-mutations';
import { OVERLAY_TAG } from './overlay-tags';
import { portalContainer } from './portal';

export { FEEDBACK_TAG, HOST_TAGS, isInsideMarkLayer, OVERLAY_TAG } from './overlay-tags';

export const overlayHost = (): Element | null => document.querySelector(OVERLAY_TAG);

/** A page that already has MarkLayer on it: the web app, or a site running the widget. */
export function pageHasMarkLayer(): boolean {
  const { marklayer, marklayerWidget } = document.documentElement.dataset;
  return Boolean(marklayer || marklayerWidget);
}

/**
 * The one way an overlay enters a page, shared by the extension and the widget.
 * `container` already sits inside its shadow root. Returns the unmount.
 */
export function mountOverlay({ container, app }: { container: HTMLElement; app: ComponentChild }): () => void {
  const root = container.getRootNode();
  const hostEl = root instanceof ShadowRoot ? root.host : null;
  let zoomWatch: ResizeObserver | undefined;
  let zoomFrame = 0;

  if (hostEl instanceof HTMLElement) {
    // The top layer, via a manual popover: it is laid out against the
    // viewport no matter what ancestors do (a transform on <html> defeats
    // even `position: fixed`), and it paints above any page z-index — a page
    // with its own `z-index: 2147483647` bar used to cover the toolbar.
    // `manual` so nothing light-dismisses it; Esc is ours to handle.
    if ('popover' in hostEl) {
      hostEl.popover = 'manual';
      try {
        hostEl.showPopover();
      } catch {
        // Already showing, or the element is not connected yet — the CSS
        // still positions the overlay correctly either way.
      }
    }
    // A page `zoom` on <html> compounds into the host, drawing every layer
    // at that multiple of its viewport-sized buffer. `zoom: 1` can't undo
    // it (nested zooms multiply); the inverse does.
    const unzoom = () => {
      const z = Number.parseFloat(getComputedStyle(document.documentElement).zoom);
      const next = z > 0 ? String(1 / z) : '';
      if (hostEl.style.zoom === next) return;
      hostEl.style.zoom = next;
      // Every element rect just moved, and neither scroll nor resize fires for a CSS zoom.
      scrollTick.value++;
    };
    unzoom();
    // The host fills the viewport, so any page zoom resizes its box, one set by a media query or a
    // late stylesheet included. Next frame, as zooming the observed box in its own callback loops.
    zoomWatch = new ResizeObserver(() => {
      if (zoomFrame) return;
      zoomFrame = requestAnimationFrame(() => {
        zoomFrame = 0;
        unzoom();
      });
    });
    zoomWatch.observe(hostEl);
  }

  // Named rather than matched by shape: style.css styles `.ml-root`, and the
  // container is the only element the app owns directly under the shadow root.
  container.classList.add('ml-root');
  portalContainer.value = container;
  render(app, container);

  return () => {
    zoomWatch?.disconnect();
    cancelAnimationFrame(zoomFrame);
    portalContainer.value = null;
    render(null, container);
  };
}
