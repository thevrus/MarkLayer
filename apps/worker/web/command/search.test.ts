import { describe, expect, test } from 'bun:test';
import { rankItems } from './search';

const titles = (items: { title: string }[]) => items.map((i) => i.title);

describe('rankItems', () => {
  test('a title prefix beats a word inside a title, which beats a keyword hit', () => {
    const items = [
      { title: 'Open board', keywords: 'share triage' },
      { title: 'Copy share link' },
      { title: 'Share link' },
    ];
    expect(titles(rankItems({ query: 'share', items }))).toEqual(['Share link', 'Copy share link', 'Open board']);
  });

  test('every word must match somewhere, or the row is dropped', () => {
    const items = [
      { title: 'Comment 3', keywords: 'header is too tall' },
      { title: 'Comment 4', keywords: 'header' },
    ];
    expect(titles(rankItems({ query: 'header tall', items }))).toEqual(['Comment 3']);
  });

  test('an empty query keeps the order the list was built in', () => {
    const items = [{ title: 'b' }, { title: 'a' }, { title: 'c' }];
    expect(titles(rankItems({ query: '  ', items }))).toEqual(['b', 'a', 'c']);
  });
});
