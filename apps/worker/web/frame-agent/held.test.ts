import { expect, test } from 'bun:test';
import type { AnchorResult } from '../../shared/frame-protocol';
import { heldTracker } from './held';

const at = (id: string, y: number): AnchorResult => ({
  id,
  x: 0,
  y,
  dx: 0,
  dy: 0,
  scaleX: 1,
  scaleY: 1,
  strategy: 'primary',
});

test('a mark on a stuck header is held, one in the flow is not', () => {
  const held = heldTracker();
  expect(held({ results: [at('header', 20), at('flow', 900)], scrollY: 0 })).toBeUndefined();
  expect(held({ results: [at('header', 320), at('flow', 900)], scrollY: 300 })).toEqual({
    ids: ['header'],
    scrollY: 300,
  });
});

test('a header that comes unstuck is let go', () => {
  const held = heldTracker();
  held({ results: [at('header', 20)], scrollY: 0 });
  held({ results: [at('header', 320)], scrollY: 300 });
  expect(held({ results: [at('header', 320)], scrollY: 400 })).toBeUndefined();
});

test('a reflow without a scroll leaves the held marks alone', () => {
  const held = heldTracker();
  held({ results: [at('header', 20)], scrollY: 0 });
  held({ results: [at('header', 320)], scrollY: 300 });
  expect(held({ results: [at('header', 340)], scrollY: 300 })?.ids).toEqual(['header']);
});
