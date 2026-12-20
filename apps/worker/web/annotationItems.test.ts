import { afterEach, describe, expect, it } from 'bun:test';
import { operations } from '@ext/lib/ops';
import type { CommentOp } from '@ext/lib/types';
import { stepTarget, visibleAnnotationItems } from './annotationItems';
import { commentFilter } from './ui-state';

const comment = (over: Partial<CommentOp>): CommentOp => ({
  id: 'c1',
  tool: 'comment',
  num: 1,
  text: 'note',
  x: 0,
  y: 0,
  color: '#f00',
  lineWidth: 2,
  ts: 1,
  ...over,
});

afterEach(() => {
  operations.value = [];
  commentFilter.value = 'all';
});

/** Ids in panel order (top of page first), whatever the ops were inserted as. */
const ids = () => visibleAnnotationItems().map((i) => i.op.id);

describe('visibleAnnotationItems', () => {
  it('orders by page position and narrows comments by the panel filter', () => {
    operations.value = [
      comment({ id: 'low', y: 300, status: 'open' }),
      comment({ id: 'top', y: 100, status: 'resolved' }),
      comment({ id: 'mid', y: 200, status: 'open' }),
    ];
    expect(ids()).toEqual(['top', 'mid', 'low']);
    commentFilter.value = 'open';
    expect(ids()).toEqual(['mid', 'low']);
  });
});

describe('stepTarget', () => {
  it('steps from the focused item and stops at both ends', () => {
    operations.value = [comment({ id: 'a', y: 1 }), comment({ id: 'b', y: 2 }), comment({ id: 'c', y: 3 })];
    const items = visibleAnnotationItems();
    expect(stepTarget({ items, focusedId: 'a', delta: 1 })?.op.id).toBe('b');
    expect(stepTarget({ items, focusedId: 'c', delta: -1 })?.op.id).toBe('b');
    expect(stepTarget({ items, focusedId: 'a', delta: -1 })).toBeNull();
    expect(stepTarget({ items, focusedId: 'c', delta: 1 })).toBeNull();
  });

  it('with nothing focused, next is the first item and previous the last', () => {
    operations.value = [comment({ id: 'a', y: 1 }), comment({ id: 'b', y: 2 })];
    const items = visibleAnnotationItems();
    expect(stepTarget({ items, focusedId: null, delta: 1 })?.op.id).toBe('a');
    expect(stepTarget({ items, focusedId: null, delta: -1 })?.op.id).toBe('b');
  });

  it('is null for an empty list', () => {
    expect(stepTarget({ items: [], focusedId: null, delta: 1 })).toBeNull();
  });
});
