import { expect, test } from 'bun:test';
import { classProblem, spacingOffenders } from './spacing';

// Nothing renders wrong when a bare `gap-1.5` slips back in; the scale just quietly stops being one.
test('every padding, margin and gap in the product comes from the spacing scale', () => {
  expect(spacingOffenders()).toEqual([]);
});

// A misspelt name emits no CSS at all, so the element silently loses its spacing.
test('flags what Tailwind would drop or the scale already names', () => {
  expect(classProblem('p-pannel')).toBe('unknown spacing name');
  expect(classProblem('sm:-mx-1.5')).toBe('spacing must use a scale name');
  expect(classProblem('p-[20px]')).toBeNull();
  expect(classProblem('p-[16px]')).toBe('arbitrary length that has a scale name');
  expect(classProblem('w-[calc(100%-6px)]')).toBeNull();
  expect(classProblem('ml-navigate')).toBeNull();
  expect(classProblem('gap-item')).toBeNull();
});
