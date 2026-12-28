import { geist } from '@ext/lib/geist';
import { cn } from '@marklayer/ui/cn';
import { computed } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { annotationPanelOpen, infoPanelOpen } from './ui-state';
import { pagesPanelOpen } from './viewer/documentPages';
import { compactChrome, panelsDocked } from './viewer-state';

const PANEL_BASE = cn(geist.surface, 'flex flex-col overflow-hidden');

/**
 * The desktop panels as flush sidebars: square, hard against the window edge, and
 * separated from the frame by one inner hairline rather than an all-round shadow —
 * a panel welded to an edge has no side for a shadow to fall on. Layered above the
 * toolbar (z-2147483646) so a sidebar covers it instead of being covered by it.
 */
export const PANEL_SIDEBAR = cn(
  'absolute inset-y-0 z-2147483647 flex flex-col overflow-hidden bg-(--ds-background-100)',
);
export const PANEL_TRANSITION = 'transition-[opacity,translate] duration-ml-slow ease-ml-spring';

/** Width of the docked variant, and the `m-group` gutters around it. The viewer subtracts
 *  both when auto-fitting a device frame, since a docked panel takes real width from it. */
export const DOCKED_ANNOTATION_WIDTH = 340;
export const DOCK_GUTTER = 24;
export const INFO_PANEL_WIDTH = 300;
export const PAGES_PANEL_WIDTH = 168;

/** Width the open panels cover on each side of the window. On a phone they are a bottom sheet and cover neither. */
export const panelInsets = computed(() => {
  if (compactChrome.value) return { left: 0, right: 0 };
  const gutter = panelsDocked.value ? DOCK_GUTTER : 0;
  return {
    left: infoPanelOpen.value ? INFO_PANEL_WIDTH + gutter : pagesPanelOpen.value ? PAGES_PANEL_WIDTH : 0,
    right: annotationPanelOpen.value ? DOCKED_ANNOTATION_WIDTH + gutter : 0,
  };
});

/** Publish `panelInsets` as CSS variables so the shared toolbar centres in the uncovered width. The extension never sets them. */
export function publishPanelInsets() {
  const { left, right } = panelInsets.value;
  document.documentElement.style.setProperty('--ml-inset-left', `${left}px`);
  document.documentElement.style.setProperty('--ml-inset-right', `${right}px`);
}

/** Horizontal space the panels standing beside the frame take from it. The page thumbnails always do. */
export function dockedPanelsWidth(): number {
  if (!panelsDocked.value) return pagesPanelOpen.value ? PAGES_PANEL_WIDTH : 0;
  const { left, right } = panelInsets.value;
  return left + right;
}

/**
 * A panel docked beside the device frame (rather than overlaid on it), shared
 * by the annotation panel and the viewer's info panel so the collapse trick —
 * width-to-0 with `!mx-0 !p-0 !border-0` to erase the gutter — lives once.
 */
export function DockedPanel({
  visible,
  width,
  children,
}: {
  visible: boolean;
  width: number;
  children: ComponentChildren;
}) {
  return (
    <div
      class={cn(
        'shrink-0 m-group rounded-xl',
        PANEL_TRANSITION,
        PANEL_BASE,
        visible ? 'opacity-100' : 'opacity-0 !mx-0 !p-0 !border-0',
      )}
      style={{ width: visible ? width : 0 }}
    >
      {children}
    </div>
  );
}
