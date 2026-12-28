import { uiHidden } from '@ext/lib/ui-state';
import { batch, computed, signal } from '@preact/signals';
import { AGENT_COMMAND } from '../../shared/frame-protocol';
import { currentPage, pageScrollTop } from '../doc-pages';
import { infoPanelOpen, showInfoPanel, showPagesPanel } from '../ui-state';
import { compactChrome, iframeScrollY } from '../viewer-state';
import { tellViewerFrame, viewerLink } from './viewerLink';

/** The framed PDF's pages; empty for a web page, an image or a one-page file, which have nothing to move between. */
export const documentPages = computed(() => {
  const spans = viewerLink.pages.value?.spans ?? [];
  return spans.length > 1 ? spans : [];
});

/** The last jump, with its document so it says nothing about the next one. */
const jump = signal<{ doc: string; page: number } | null>(null);

export const pageOnScreen = computed(() =>
  currentPage({
    pages: documentPages.value,
    scrollY: iframeScrollY.value,
    viewHeight: viewerLink.viewport.value?.height ?? window.innerHeight,
    target: jump.value && jump.value.doc === viewerLink.pages.value?.doc ? jump.value.page : null,
  }),
);

export function goToPage(page: number) {
  const doc = viewerLink.pages.peek()?.doc;
  const top = pageScrollTop({ pages: documentPages.peek(), page });
  if (!doc || top === null) return;
  jump.value = { doc, page };
  // Never smooth: gliding past pages renders each one, and a rendered page is kept for good.
  tellViewerFrame({ type: AGENT_COMMAND.scrollTo, top, smooth: false });
}

/** Details takes the same edge and wins it while open; a phone has no room for either beside the page. */
export const pagesPanelOpen = computed(
  () =>
    showPagesPanel.value &&
    documentPages.value.length > 0 &&
    !infoPanelOpen.value &&
    !uiHidden.value &&
    !compactChrome.value,
);

/** Every door to the thumbnails: opening them takes the edge back from Details. */
export function togglePagesPanel() {
  const open = !pagesPanelOpen.peek();
  batch(() => {
    showInfoPanel.value = false;
    showPagesPanel.value = open;
  });
  return open;
}
