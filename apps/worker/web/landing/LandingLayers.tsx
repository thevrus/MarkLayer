import { CommentPopover } from '@ext/components/CommentPopover';
import { InspectorLayer } from '@ext/components/InspectorLayer';
import { Toasts } from '@ext/components/Toasts';
import { Toolbar } from '@ext/components/Toolbar';
import { comments as commentsComputed, selections } from '@ext/lib/ops';
import { color, lineWidth } from '@ext/lib/prefs';
import { makeTextOp } from '@ext/lib/text-op';
import { activeTool } from '@ext/lib/tool-state';
import { frameViewport } from '../iframeOverlay';
import { TextInputOverlay } from '../shared';
import { commentPopover, selectionPopover, textInput } from '../ui-state';
import { pushDeviceOp } from '../viewer-state';
import { WebCommentPin } from '../WebCommentPin';
import { WebSelectionHighlight } from '../WebSelectionHighlight';
import { WebSelectionPopover } from '../WebSelectionPopover';
import { embedInView } from './landing-state';

// A lazy chunk so the hero never waits on Base UI, which outweighs the rest of the page.
// Two exports: the canvas sits between them in Landing, and DOM order breaks z ties.

/** Pins, highlights and the text tool's click layer: under the canvas. */
export function LandingMarks() {
  const tool = activeTool.value;
  const showTextCursor = tool === 'text';
  const showCommentCursor = tool === 'comment';
  const comments = commentsComputed.value;

  return (
    <section class="contents" aria-label="Comments on this page">
      {/* Comment overlay: absolute, spanning the document, with `scrollY` held at 0 like the canvas
          below. A `fixed` layer needed `window.scrollY` read at render, which goes stale on scroll
          because nothing re-renders it, so pins froze at a viewport offset. */}
      <div
        class="absolute inset-0 z-2147483646 overflow-hidden"
        style={{
          pointerEvents: showCommentCursor ? 'auto' : 'none',
          cursor: showCommentCursor ? 'crosshair' : 'default',
        }}
        onClick={(e) => {
          if (tool !== 'comment') return;
          commentPopover.value = { x: e.clientX, y: e.clientY + (window.scrollY || 0) };
        }}
      >
        {comments.map((c) => (
          <WebCommentPin key={c.id} op={c} scrollY={0} />
        ))}
        {commentPopover.value && (
          <CommentPopover
            at={{ x: commentPopover.value.x, y: commentPopover.value.y }}
            anchorAt={{ x: commentPopover.value.x, y: commentPopover.value.y }}
            capture={() => ({ captureViewport: frameViewport() })}
            push={pushDeviceOp}
            onClose={() => {
              commentPopover.value = null;
            }}
          />
        )}
      </div>

      {/* Selection highlights. A hovered or held card steps up to the comment
          layer's z and wins on DOM order, or the pins and canvas cover it. */}
      <div
        class="absolute inset-0 z-2147483645 pointer-events-none overflow-hidden
               has-[[data-marker]:hover]:z-2147483646 has-[[data-held]]:z-2147483646"
      >
        {selections.value.map((op) => (
          <WebSelectionHighlight key={op.id} op={op} scrollY={0} />
        ))}
      </div>
      {selectionPopover.value && (
        <WebSelectionPopover
          {...selectionPopover.value}
          onClose={() => {
            selectionPopover.value = null;
          }}
        />
      )}

      <div
        class="absolute inset-0 z-2147483646"
        style={{ pointerEvents: showTextCursor ? 'auto' : 'none', cursor: showTextCursor ? 'text' : 'default' }}
        onClick={(e) => {
          if (tool !== 'text') return;
          textInput.value = { x: e.clientX, y: e.clientY + (window.scrollY || 0) };
        }}
      />
      {textInput.value && (
        <TextInputOverlay
          x={textInput.value.x}
          y={textInput.value.y}
          scrollY={0}
          onCommit={(text) => {
            if (text && textInput.value) {
              pushDeviceOp(
                makeTextOp({
                  text,
                  ...textInput.value,
                  color: color.value,
                  lineWidth: lineWidth.value,
                  viewport: { width: window.innerWidth, height: window.innerHeight },
                }),
              );
            }
            textInput.value = null;
          }}
        />
      )}
    </section>
  );
}

/** The inspector, the docked toolbar and toasts: over the canvas. */
export function LandingChrome() {
  return (
    <>
      <InspectorLayer />

      {/* Steps aside while the demo window's own toolbar is on screen:
          that is the one to use there, and two identical bars stacked at the
          bottom edge read as a rendering fault. */}
      <section
        class="lp-toolbar-in hidden sm:block z-2147483647"
        aria-label="Annotation tools"
        data-away={embedInView.value ? 'true' : undefined}
      >
        <Toolbar />
      </section>

      <Toasts offset="below-bar" />
    </>
  );
}
