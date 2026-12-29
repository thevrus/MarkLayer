import { expect, test } from 'bun:test';
import { mergeLines } from './mergeLines';

test('a link and its text on one line become one box, and the next line stays its own', () => {
  const text = { x: 10, y: 100, width: 200, height: 18 };
  const link = { x: 210, y: 99, width: 80, height: 20 };
  const next = { x: 10, y: 126, width: 60, height: 18 };
  expect(mergeLines([text, link, link, next])).toEqual([{ x: 10, y: 99, width: 280, height: 20 }, next]);
});
