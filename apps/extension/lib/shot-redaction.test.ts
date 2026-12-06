import { afterEach, describe, expect, mock, spyOn, test } from 'bun:test';
import { snapshotArea } from './area-shot';
import { snapshotPin } from './pin-shot';

/** happy-dom has no 2D context: hand the encoder a canvas that records what is filled and encodes to a stub. */
function recordingCanvas() {
  const fills: number[][] = [];
  const ctx = {
    drawImage() {},
    save() {},
    restore() {},
    setTransform() {},
    beginPath() {},
    arc() {},
    fill() {},
    stroke() {},
    fillRect: (...args: number[]) => {
      fills.push(args);
    },
  };
  const canvas = document.createElement('canvas');
  Object.defineProperty(canvas, 'getContext', { value: () => ctx });
  Object.defineProperty(canvas, 'toBlob', { value: (done: (b: Blob | null) => void) => done(new Blob(['jpeg'])) });
  spyOn(document, 'createElement').mockReturnValue(canvas);
  return fills;
}

afterEach(() => {
  mock.restore();
});

/** A DPR 2 capture of an 800x500 CSS px crop. */
const shot = async () => ({ width: 1600, height: 1000, close() {} });
const failingSecondRead = () => {
  let calls = 0;
  return () => {
    calls += 1;
    if (calls > 1) throw new Error('anchor resolve failed');
    return [];
  };
};

describe('snapshotPin', () => {
  const base = { pin: { x: 10, y: 1010 }, viewport: { x: 0, y: 1000, width: 1280, height: 720 }, color: '#f43f5e' };

  // The pixels under the box are what is uploaded if this misses, and nothing on screen would show it.
  test('fills each redaction over the shot at device px before uploading', async () => {
    const fills = recordingCanvas();
    const upload = mock(async () => 'id');
    const redactions = () => [{ x: 100, y: 1100, width: 50, height: 20 }];
    expect(await snapshotPin({ ...base, shoot: shot, redactions, upload })).toBe('id');
    expect(fills).toContainEqual([200, 200, 100, 40]);
  });

  test('uploads nothing when the redactions cannot be read after the capture', async () => {
    recordingCanvas();
    const upload = mock(async () => 'id');
    expect(await snapshotPin({ ...base, shoot: shot, redactions: failingSecondRead(), upload })).toBeNull();
    expect(upload).not.toHaveBeenCalled();
  });
});

describe('snapshotArea', () => {
  const base = {
    rect: { x: 0, y: 1000, w: 800, h: 500 },
    scroll: { x: 0, y: 1000 },
    viewport: { width: 1280, height: 720 },
    ops: [],
  };

  test('uploads nothing when the redactions cannot be read after the capture', async () => {
    recordingCanvas();
    const upload = mock(async () => 'id');
    expect(await snapshotArea({ ...base, shoot: shot, redactions: failingSecondRead(), upload })).toBeNull();
    expect(upload).not.toHaveBeenCalled();
  });
});
