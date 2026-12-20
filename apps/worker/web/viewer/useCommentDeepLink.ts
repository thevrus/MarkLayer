import { useSignalEffect } from '@preact/signals';
import { collectAnnotationItems, itemAnchor } from '../annotationItems';
import { whenCommentAppears } from '../comment-link';
import { pendingCommentLink } from '../ui-state';
import { openAnnotation } from '../viewer-actions';

/**
 * A `#c=<id>` deep link: wait for its op to arrive over the socket, then open it
 * and scroll to it, once. Focusing another comment first clears the link and ends the wait.
 */
export function useCommentDeepLink({ scrollTo }: { scrollTo: (y: number) => void }) {
  useSignalEffect(() => {
    const id = pendingCommentLink.value;
    if (!id) return;
    return whenCommentAppears({
      id,
      onFound: (op) => {
        openAnnotation(op.id);
        pendingCommentLink.value = null;
        const item = collectAnnotationItems().find((i) => i.op.id === op.id);
        if (item) scrollTo(itemAnchor(item).y);
      },
    });
  });
}
