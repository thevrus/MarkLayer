import { describe, expect, test } from 'bun:test';
import type { RedactOp } from '@ext/lib/types';
import { redactionBoxes } from './redactions';

const redact = (over: Partial<RedactOp> = {}): RedactOp => ({
  id: 'r1',
  tool: 'redact',
  color: '#111111',
  lineWidth: 0,
  startX: 10,
  startY: 20,
  endX: 110,
  endY: 60,
  ts: 1,
  ...over,
});
const at = (strategy: 'primary' | null) => () => ({ x: 5, y: 6, width: 7, height: 8, strategy });

describe('redactionBoxes', () => {
  // The phone layout shows the same customer data: a desktop redaction must still cover it there.
  test('places a desktop redaction while the view is mobile', () => {
    expect(redactionBoxes({ ops: [redact()], device: 'mobile', place: at('primary') })).toEqual([
      { x: 5, y: 6, width: 7, height: 8 },
    ]);
  });

  test('refuses a redaction from another device that no anchor carries here', () => {
    expect(() => redactionBoxes({ ops: [redact({ device: 'desktop' })], device: 'mobile', place: at(null) })).toThrow();
  });

  test('keeps an unanchored redaction on the device it was drawn on, at its stored place', () => {
    expect(redactionBoxes({ ops: [redact({ device: 'tablet' })], device: 'tablet', place: at(null) })).toHaveLength(1);
  });
});
