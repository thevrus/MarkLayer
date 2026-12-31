import { operations } from '@ext/lib/ops';
import type { DrawOp } from '@ext/lib/types';
import { isRootAnnotation, opVideoTime } from '@marklayer/types/ops';
import { computed } from '@preact/signals';
import { opMatchesDevice } from '../viewer-state';

export interface VideoMark {
  op: DrawOp;
  time: number;
}

/** Everything left on the video at this width, in the order it plays. Replies sit on their thread's mark. */
export const videoMarks = computed<VideoMark[]>(() =>
  operations.value
    .flatMap((op) => {
      const time = opVideoTime(op);
      const reply = op.tool === 'comment' && !isRootAnnotation(op);
      return time === undefined || reply || op.tool === 'eraser' || !opMatchesDevice(op) ? [] : [{ op, time }];
    })
    .sort((a, b) => a.time - b.time),
);
