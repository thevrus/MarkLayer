import { describe, expect, test } from 'bun:test';
import { thumbnailTarget } from './thumbnailTarget';

const pages = [{ id: 'home' }, { id: 'about' }];

describe('thumbnailTarget', () => {
  test('a project page pictures itself, whichever page leads its row', () => {
    expect(thumbnailTarget({ project: 'p', pages, pageIdx: 1, annotation: 'home' })).toBe('about');
    expect(thumbnailTarget({ project: 'p', pages, pageIdx: 5, annotation: 'home' })).toBeNull();
  });

  test('a single page is pictured by itself, and an empty id is not a target', () => {
    expect(thumbnailTarget({ project: null, pages: [], pageIdx: 0, annotation: 'solo' })).toBe('solo');
    expect(thumbnailTarget({ project: null, pages: [], pageIdx: 0, annotation: '' })).toBeNull();
  });
});
