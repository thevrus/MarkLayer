import {
  bindFigmaKeys,
  bindKeymap,
  HISTORY_KEYS,
  type KeyBinding,
  pushDismisser,
  useDismissible,
} from '@ext/lib/keymap';
import { redo, undo } from '@ext/lib/ops';
import { useSignalEffect } from '@preact/signals';
import { itemAnchor, stepTarget, visibleAnnotationItems } from '../annotationItems';
import { refit, stepCanvasZoom, zoomCanvasTo } from '../deviceCamera';
import { focusedAnnotationId, showAnnotationPanel, showBoard, showCommandPanel, showInfoPanel } from '../ui-state';
import { openAnnotation, setBoardOpen } from '../viewer-actions';
import { deviceOverview, isReadonly, stepZoom, viewerZoom } from '../viewer-state';
import { documentPages, goToPage, pageOnScreen } from './documentPages';
import { nudgeVideo, togglePlaying, videoState } from './videoPlayer';
import { viewerEscape } from './viewerEscape';

type Handler = (e: KeyboardEvent) => void;

const pd =
  (fn: () => void): Handler =>
  (e) => {
    e.preventDefault();
    fn();
  };
const editing =
  (fn: Handler): Handler =>
  (e) => {
    if (!isReadonly.value) fn(e);
  };
const inOverview =
  (fn: () => void): Handler =>
  (e) => {
    if (deviceOverview.value) pd(fn)(e);
  };

/** Controls with their own use for the arrows, Home and End: a field, the zoom slider, a menu, a media scrubber. */
const OWNS_ARROWS =
  'input, textarea, select, video, audio, [contenteditable], [role="menu"], [role="listbox"], [role="tablist"], [role="slider"], [role="dialog"]';

/** Nothing open over the document, and nothing focused that wants the key itself. */
const documentHasKey = (e: KeyboardEvent) =>
  !showBoard.value && !deviceOverview.value && !(e.target instanceof Element && e.target.closest(OWNS_ARROWS));

/** Turns the page of a PDF. A web page keeps these keys, as does whatever is focused or open over the document. */
const turnPage =
  (to: () => number): Handler =>
  (e) => {
    if (e.defaultPrevented || !documentPages.value.length || !documentHasKey(e)) return;
    e.preventDefault();
    goToPage(to());
  };

const FRAME_SECONDS = 1 / 30;

/** A key the video takes while one is open; `otherwise` is what the key does on any other page. */
const onVideo =
  ({ run, otherwise }: { run: () => void; otherwise?: Handler }): Handler =>
  (e) => {
    if (!videoState.value) return otherwise?.(e);
    if (!documentHasKey(e)) return;
    e.preventDefault();
    run();
  };

const BINDINGS: KeyBinding[] = [
  { keys: '$mod+KeyR', on: editing(pd(() => window.location.reload())) },
  ...HISTORY_KEYS.undo.keys.map((keys) => ({ keys, on: editing(pd(undo)) })),
  ...HISTORY_KEYS.redo.keys.map((keys) => ({ keys, on: editing(pd(redo)) })),
  // The board is the same annotations in another arrangement, so a read-only guest
  // gets it too. ⌘B is free in a browser: the bookmarks bar is ⌘⇧B.
  { keys: '$mod+KeyB', on: pd(() => setBoardOpen({ open: !showBoard.value, via: 'shortcut' })) },
  // Read-only too: most of what it reaches is finding things, not changing them.
  {
    keys: '$mod+KeyK',
    on: pd(() => {
      showCommandPanel.value = !showCommandPanel.value;
    }),
  },
  // One owner per key: while the device canvas is up, zoom means its camera.
  { keys: '$mod+Equal', on: pd(() => (deviceOverview.value ? stepCanvasZoom(1) : stepZoom(1))) },
  { keys: '$mod+Minus', on: pd(() => (deviceOverview.value ? stepCanvasZoom(-1) : stepZoom(-1))) },
  {
    keys: '$mod+Digit0',
    on: pd(() => {
      if (deviceOverview.value) refit();
      else viewerZoom.value = 'auto';
    }),
  },
  { keys: 'Shift+Digit1', on: inOverview(refit) },
  { keys: 'Shift+Digit0', on: inOverview(() => zoomCanvasTo(1)) },
  {
    keys: 'ArrowLeft',
    on: onVideo({ run: () => nudgeVideo(-1), otherwise: turnPage(() => pageOnScreen.value - 1) }),
  },
  {
    keys: 'ArrowRight',
    on: onVideo({ run: () => nudgeVideo(1), otherwise: turnPage(() => pageOnScreen.value + 1) }),
  },
  // One frame at 30fps, the way video editors step.
  { keys: 'Comma', on: onVideo({ run: () => nudgeVideo(-FRAME_SECONDS) }) },
  { keys: 'Period', on: onVideo({ run: () => nudgeVideo(FRAME_SECONDS) }) },
  {
    keys: 'Space',
    on: (e) => {
      if (!e.repeat) onVideo({ run: togglePlaying })(e);
    },
  },
  { keys: 'Home', on: turnPage(() => 1) },
  { keys: 'End', on: turnPage(() => documentPages.value.length) },
  { keys: 'Escape', on: viewerEscape },
];

export function useViewerKeymap({ scrollTo }: { scrollTo: (y: number) => void }) {
  useSignalEffect(() => {
    const unbind = bindKeymap({ scope: window, bindings: BINDINGS });
    // Zoom, panning and the Alt measure readout are navigation, so a read-only viewer keeps them.
    const unbindFigma = bindFigmaKeys({ target: window, guard: editing, viewGuard: (fn) => fn });
    // J/K walk the panel's list. Gated on the panel: keys pressed in the frame are
    // replayed here as `ml-key`, and the host page may use J/K itself. Read-only
    // guests step too — nothing here writes. Bound apart from BINDINGS because the
    // step scrolls through the viewer's own frame.
    const step =
      (delta: 1 | -1): Handler =>
      (e) => {
        if (!showAnnotationPanel.value) return;
        e.preventDefault();
        const item = stepTarget({ items: visibleAnnotationItems(), focusedId: focusedAnnotationId.value, delta });
        if (!item) return;
        openAnnotation(item.op.id);
        scrollTo(itemAnchor(item).y);
      };
    const unbindStep = bindKeymap({
      scope: window,
      bindings: [
        { keys: 'KeyJ', on: step(1) },
        { keys: 'KeyK', on: step(-1) },
      ],
    });
    return () => {
      unbind();
      unbindFigma();
      unbindStep();
    };
  });

  // Together in one effect, so the detail always sits above the panel that holds it.
  useSignalEffect(() => {
    const offs: (() => void)[] = [];
    if (showAnnotationPanel.value) {
      offs.push(
        pushDismisser(() => {
          showAnnotationPanel.value = false;
        }),
      );
    }
    if (focusedAnnotationId.value) {
      offs.push(
        pushDismisser(() => {
          focusedAnnotationId.value = null;
        }),
      );
    }
    return () => {
      for (const off of offs) off();
    };
  });

  useDismissible({
    open: showInfoPanel,
    close: () => {
      showInfoPanel.value = false;
    },
  });
}
