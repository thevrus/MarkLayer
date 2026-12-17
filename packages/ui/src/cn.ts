import { createCn } from 'cnfast';
import { SPACING_STEPS, TEXT_STEPS } from './scale.generated';

export type { ClassValue } from 'cnfast';

/**
 * The type and spacing scales' names, taught to the class merger.
 *
 * `cn` is clsx + tailwind-merge (via cnfast, ~3.8x faster with byte-identical
 * output). tailwind-merge resolves an unrecognised `text-*` to the *colour*
 * group, which has a catch-all matcher, so `cn('text-meta', 'text-inherit')`
 * silently dropped the size and the element fell back to the inherited 16px.
 * Spacing names (`p-panel`) were unknown to it too, so they never conflicted
 * with each other or with a number. Both lists are generated from the @theme
 * blocks (`bun run gen:scale`); a test fails when they drift.
 */
export const cn = createCn({
  extend: {
    theme: { spacing: SPACING_STEPS },
    classGroups: {
      'font-size': [{ text: TEXT_STEPS }],
    },
  },
});
