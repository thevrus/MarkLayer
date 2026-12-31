import { afterEach, describe, expect, it } from 'bun:test';
import { operations } from '@ext/lib/ops';
import type { CommentOp } from '@ext/lib/types';
import { commentFilter, focusedAnnotationId, seekVideoTo, showAnnotationPanel } from './ui-state';
import { openAnnotation } from './viewer-actions';

const comment = (over: Partial<CommentOp>): CommentOp => ({
  id: 'c1',
  tool: 'comment',
  num: 1,
  text: 'logo is blurry',
  x: 0,
  y: 0,
  color: '#f00',
  lineWidth: 2,
  ts: 1,
  ...over,
});

// Read through a call: a direct read right after assigning is narrowed to the assigned literal.
const filter = () => commentFilter.value;

afterEach(() => {
  operations.value = [];
  commentFilter.value = 'all';
  showAnnotationPanel.value = false;
});

describe('openAnnotation', () => {
  it('clears a status filter that would hide the opened thread', () => {
    operations.value = [comment({ id: 'open-one', status: 'open' })];
    commentFilter.value = 'resolved';
    openAnnotation('open-one');
    expect(filter()).toBe('all');
    expect(focusedAnnotationId.value).toBe('open-one');
  });

  it('takes a video to the moment the note was left on, the very start included', () => {
    const sought: number[] = [];
    seekVideoTo.value = (time) => sought.push(time);
    operations.value = [comment({ id: 'start', videoTime: 0 }), comment({ id: 'page-note' })];
    openAnnotation('start');
    openAnnotation('page-note');
    seekVideoTo.value = null;
    expect(sought).toEqual([0]);
  });

  it('keeps a filter the thread already passes', () => {
    operations.value = [comment({ id: 'done', status: 'resolved' })];
    commentFilter.value = 'resolved';
    openAnnotation('done');
    expect(filter()).toBe('resolved');
  });
});
