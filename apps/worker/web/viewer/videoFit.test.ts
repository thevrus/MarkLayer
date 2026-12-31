import { expect, test } from 'bun:test';
import { fitVideo } from './videoFit';

const stage = { width: 402, height: 600 };

test('a portrait clip from a desktop room fills the phone and is centred', () => {
  const box = { top: 0, width: 480, height: 640 };
  const { scale, left, top } = fitVideo({ box, stage, frameWidth: 1280, maxScale: 2 });
  expect(box.width * scale).toBeCloseTo(402);
  expect(left + ((1280 - box.width) / 2) * scale).toBeCloseTo(0);
  expect(top).toBeCloseTo((600 - box.height * scale) / 2);
});

test('a clip taller than the stage is held to its height', () => {
  const box = { top: 0, width: 360, height: 640 };
  const { scale, top } = fitVideo({ box, stage, frameWidth: 1280, maxScale: 2 });
  expect(box.height * scale).toBeCloseTo(600);
  expect(top).toBeCloseTo(0);
});
