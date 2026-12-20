import { afterEach, describe, expect, it } from 'bun:test';
import { operations } from '@ext/lib/ops';
import type { CommentOp } from '@ext/lib/types';
import { commentHashSync, parseCommentHash, urlWithComment, whenCommentAppears, withCommentHash } from './comment-link';

const comment = (id: string): CommentOp => ({
  id,
  tool: 'comment',
  num: 1,
  text: 'logo is blurry',
  x: 0,
  y: 0,
  color: '#f00',
  lineWidth: 2,
  ts: 1,
});

afterEach(() => {
  operations.value = [];
});

describe('parseCommentHash', () => {
  it('reads the comment id', () => {
    expect(parseCommentHash('#c=abc')).toBe('abc');
  });

  it('finds c beside other hash params', () => {
    expect(parseCommentHash('#error=self&c=abc')).toBe('abc');
    expect(parseCommentHash('#c=abc&error=self')).toBe('abc');
  });

  it('returns null for an empty or malformed hash', () => {
    expect(parseCommentHash('')).toBeNull();
    expect(parseCommentHash('#')).toBeNull();
    expect(parseCommentHash('#c')).toBeNull();
    expect(parseCommentHash('#c=')).toBeNull();
    expect(parseCommentHash('#error=self')).toBeNull();
    expect(parseCommentHash('#other=1')).toBeNull();
  });
});

describe('withCommentHash', () => {
  it('round-trips through parseCommentHash', () => {
    const hash = withCommentHash({ hash: '', id: 'abc' });
    expect(hash).toBe('#c=abc');
    expect(parseCommentHash(hash)).toBe('abc');
  });

  it('keeps other hash params when setting and clearing', () => {
    expect(withCommentHash({ hash: '#error=self', id: 'abc' })).toBe('#error=self&c=abc');
    expect(withCommentHash({ hash: '#error=self&c=abc', id: null })).toBe('#error=self');
    expect(withCommentHash({ hash: '#c=abc', id: null })).toBe('');
  });

  it('replaces an existing comment id', () => {
    expect(withCommentHash({ hash: '#c=old', id: 'new' })).toBe('#c=new');
  });
});

describe('urlWithComment', () => {
  it('puts the comment in the hash of the full URL', () => {
    expect(urlWithComment({ href: 'https://marklayer.app/s/room?x=1', id: 'abc' })).toBe(
      'https://marklayer.app/s/room?x=1#c=abc',
    );
    expect(urlWithComment({ href: 'https://marklayer.app/s/room#error=self', id: 'abc' })).toBe(
      'https://marklayer.app/s/room#error=self&c=abc',
    );
  });
});

describe('whenCommentAppears', () => {
  it('fires once when the op arrives, and not before', () => {
    const seen: string[] = [];
    const dispose = whenCommentAppears({ id: 'target', onFound: (op) => seen.push(op.id) });

    operations.value = [comment('other')];
    operations.value = [comment('other'), comment('target')];
    operations.value = [comment('other'), comment('target'), comment('later')];
    dispose();

    expect(seen).toEqual(['target']);
  });

  it('fires immediately when the op is already there', () => {
    operations.value = [comment('target')];
    const seen: string[] = [];
    whenCommentAppears({ id: 'target', onFound: (op) => seen.push(op.id) });
    expect(seen).toEqual(['target']);
  });

  it('never fires after disposal', () => {
    const seen: string[] = [];
    const dispose = whenCommentAppears({ id: 'target', onFound: (op) => seen.push(op.id) });
    dispose();
    operations.value = [comment('target')];
    expect(seen).toEqual([]);
  });
});

describe('commentHashSync', () => {
  it('keeps an incoming deep link while its op is still on the way', () => {
    expect(commentHashSync({ hash: '#c=abc', focused: null, pending: 'abc' })).toEqual({ write: null, pending: 'abc' });
  });

  it('lets the link land on its own comment without rewriting', () => {
    expect(commentHashSync({ hash: '#c=abc', focused: 'abc', pending: 'abc' })).toEqual({
      write: null,
      pending: 'abc',
    });
  });

  it('abandons the link when someone focuses a different comment', () => {
    expect(commentHashSync({ hash: '#c=abc', focused: 'xyz', pending: 'abc' })).toEqual({
      write: '#c=xyz',
      pending: null,
    });
  });

  it('leaves a hash it does not own byte for byte', () => {
    expect(commentHashSync({ hash: '#foo', focused: null, pending: null })).toEqual({ write: null, pending: null });
  });

  it('drops the param once the comment closes', () => {
    expect(commentHashSync({ hash: '#error=self&c=abc', focused: null, pending: null })).toEqual({
      write: '#error=self',
      pending: null,
    });
  });
});
