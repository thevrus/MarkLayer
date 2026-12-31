import { operations } from '@ext/lib/ops';
import { getCommentStatus } from '@ext/lib/status-ui';
import { opVideoTime } from '@marklayer/types/ops';
import { batch } from '@preact/signals';
import { capture } from './analytics';
import { commentFilter, focusedAnnotationId, seekVideoTo, showAnnotationPanel, showBoard } from './ui-state';

/** Shows an annotation's detail. Focus without the panel renders nothing, so the two are written together. */
export function openAnnotation(id: string) {
  const op = operations.peek().find((o) => o.id === id);
  // A comment the status filter hides would land on the list instead of its thread.
  const hidden =
    op?.tool === 'comment' && commentFilter.peek() !== 'all' && getCommentStatus(op) !== commentFilter.peek();
  batch(() => {
    if (hidden) commentFilter.value = 'all';
    focusedAnnotationId.value = id;
    showAnnotationPanel.value = true;
  });
  const time = op && opVideoTime(op);
  if (time !== undefined) seekVideoTo.value?.(time);
}

/** Every door to the board. It replaces the panel rather than stacking over it. */
export function setBoardOpen({ open, via }: { open: boolean; via: string }) {
  if (showBoard.value === open) return;
  batch(() => {
    showBoard.value = open;
    if (open) showAnnotationPanel.value = false;
  });
  capture('board_toggled', { open, via });
}
