import { afterEach, describe, expect, test } from 'bun:test';
import { operations } from '@ext/lib/ops';
import type { CommentOp, DrawOp } from '@ext/lib/types';
import { deviceComments, placedMoment, pushDeviceOp, screenComments, videoMoment } from '../viewer-state';
import { videoMarks } from './videoMarks';

const comment = (over: Partial<CommentOp>): CommentOp => ({
  id: 'c',
  tool: 'comment',
  num: 1,
  text: 'logo is cropped',
  x: 0,
  y: 0,
  color: '#f00',
  lineWidth: 2,
  ts: 1,
  ...over,
});

const shown = () => screenComments.value.map((op) => op.id);
const last = () => operations.value.at(-1);

afterEach(() => {
  operations.value = [];
  videoMoment.value = null;
  placedMoment.value = null;
});

describe('marks on a video', () => {
  test('show around their own moment and at no other', () => {
    operations.value = [comment({ id: 'at-10', videoTime: 10 }), comment({ id: 'untimed' })];
    for (const [now, ids] of [
      [9, ['untimed']],
      [10, ['at-10', 'untimed']],
      [11.9, ['at-10', 'untimed']],
      [13, ['untimed']],
    ] as const) {
      videoMoment.value = now;
      expect(shown()).toEqual([...ids]);
    }
  });

  test('keep their anchor while off screen, so they come back in place', () => {
    operations.value = [comment({ id: 'at-10', videoTime: 10 })];
    videoMoment.value = 30;
    expect(shown()).toEqual([]);
    expect(deviceComments.value.map((op) => op.id)).toEqual(['at-10']);
  });

  test('a note keeps the moment it was placed on when the video has moved since', () => {
    videoMoment.value = 4.12345;
    pushDeviceOp(comment({ id: 'now' }));
    expect(last()).toMatchObject({ videoTime: 4.123 });
    placedMoment.value = 4;
    videoMoment.value = 30;
    pushDeviceOp(comment({ id: 'later' }));
    expect(last()).toMatchObject({ videoTime: 4 });
  });

  test('a redaction covers the whole video, so it is never tied to one moment', () => {
    videoMoment.value = 4;
    const redact: DrawOp = {
      id: 'r',
      tool: 'redact',
      color: '#000',
      lineWidth: 1,
      startX: 0,
      startY: 0,
      endX: 9,
      endY: 9,
      ts: 1,
    };
    pushDeviceOp(redact);
    expect(last()).not.toHaveProperty('videoTime');
  });

  test('the timeline runs in playing order and leaves replies to their thread', () => {
    operations.value = [
      comment({ id: 'b', videoTime: 20 }),
      comment({ id: 'reply', parentId: 'b', videoTime: 5 }),
      comment({ id: 'a', videoTime: 3 }),
    ];
    expect(videoMarks.value.map(({ op }) => op.id)).toEqual(['a', 'b']);
  });
});
