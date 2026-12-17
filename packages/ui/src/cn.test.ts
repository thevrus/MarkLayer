import { describe, expect, test } from 'bun:test';
import { cn } from './cn';

describe('cn', () => {
  // tailwind-merge resolves an unknown `text-*` to the colour group, so before the
  // type scale was declared to it every one of these dropped its size and the
  // element fell back to the inherited 16px — silently, in both apps' chrome.
  test('keeps a type-scale size beside a text colour', () => {
    expect(cn('text-meta font-medium', 'text-inherit')).toBe('text-meta font-medium text-inherit');
    expect(cn('text-ui text-(--ds-gray-900)')).toBe('text-ui text-(--ds-gray-900)');
    expect(cn('text-mini', 'text-red-500')).toBe('text-mini text-red-500');
  });

  test('still merges two sizes, and two colours', () => {
    expect(cn('text-meta', 'text-ui')).toBe('text-ui');
    expect(cn('text-red-500', 'text-(--ds-gray-900)')).toBe('text-(--ds-gray-900)');
  });
});

// tailwind-merge only knows numeric spacing; an unknown name never conflicted, so
// `cn(row, 'px-item')` kept both paddings and the stylesheet's order picked one.
test('merges spacing-scale names with each other and with numbers', () => {
  expect(cn('px-group gap-item', 'px-panel')).toBe('gap-item px-panel');
  expect(cn('p-panel', 'p-0')).toBe('p-0');
  expect(cn('gap-bond', 'gap-x-item')).toBe('gap-bond gap-x-item');
});
