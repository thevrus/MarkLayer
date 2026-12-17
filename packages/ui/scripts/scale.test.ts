import { expect, test } from 'bun:test';
import { SPACING_STEPS, TEXT_STEPS } from '../src/scale.generated';
import { render, spacingScale, typeScale } from './scale';

// A step added to a stylesheet and not to `cn` is a class `cn` silently mis-merges.
test('the generated scales match the stylesheets', () => {
  expect(render({ text: [...TEXT_STEPS], spacing: [...SPACING_STEPS] })).toBe(
    render({ text: typeScale(), spacing: spacingScale() }),
  );
});

test('reads the shared tokens and a site-only step', () => {
  expect(typeScale()).toEqual(expect.arrayContaining(['meta', 'ui-lg', 'hero', 'site-ui']));
  expect(spacingScale()).toEqual(expect.arrayContaining(['bond', 'panel', 'band']));
});
