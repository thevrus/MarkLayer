import { expect, test } from 'bun:test';
import { contrastRatio, over, parseColor, toHex, WHITE } from './color';

const ratio = (css: string, on = WHITE) => {
  const c = parseColor(css);
  if (!c) throw new Error(`unread ${css}`);
  return contrastRatio(c, on);
};

// The published edge cases: #767676 is the lightest grey that passes on white, #777777 the first that fails.
test('ratios match WCAG at the 4.5 line', () => {
  expect(ratio('rgb(118, 118, 118)')).toBeGreaterThan(4.5);
  expect(ratio('rgb(119, 119, 119)')).toBeLessThan(4.5);
  expect(ratio('rgb(0, 0, 0)')).toBeCloseTo(21);
});

test('see-through ink is judged as the colour it makes, in either syntax', () => {
  for (const css of ['rgba(0, 0, 0, 0.5)', 'rgb(0 0 0 / 0.5)']) {
    const half = parseColor(css);
    if (!half) throw new Error(`unread ${css}`);
    expect(toHex(over({ top: half, below: WHITE }))).toBe('#808080');
  }
});
