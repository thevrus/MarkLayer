import { expect, test } from 'bun:test';
import { videoBox } from './doc-video';

test('a video fills the frame it can without distorting, tall or wide, small or large', () => {
  expect(videoBox({ width: 1920, height: 1080, frameWidth: 1440 })).toEqual({ width: 1280, height: 720 });
  expect(videoBox({ width: 640, height: 360, frameWidth: 1440 })).toEqual({ width: 1280, height: 720 });
  expect(videoBox({ width: 1080, height: 1920, frameWidth: 1440 })).toEqual({ width: 405, height: 720 });
  expect(videoBox({ width: 1080, height: 1920, frameWidth: 390 })).toEqual({ width: 270, height: 480 });
});
