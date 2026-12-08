import { describe, expect, it } from 'bun:test';
import type { CommentOp } from '@marklayer/types/ops';
import { findPageIndex, normalizePageUrl, sameSite, siteCommentsFor } from './pageMatch';

describe('normalizePageUrl', () => {
  it('drops the fragment and tracking params', () => {
    expect(normalizePageUrl('https://a.com/x?utm_source=t&gclid=1&fbclid=2&msclkid=3&_gl=4#top')).toBe(
      'https://a.com/x',
    );
  });

  it('keeps other params, the trailing slash and path case', () => {
    expect(normalizePageUrl('https://a.com/Docs/?id=7&utm_medium=x&q=a')).toBe('https://a.com/Docs/?id=7&q=a');
    expect(normalizePageUrl('https://a.com/x/')).toBe('https://a.com/x/');
    expect(normalizePageUrl('https://a.com/X')).toBe('https://a.com/X');
  });

  it('passes an unparseable string through', () => {
    expect(normalizePageUrl('not a url')).toBe('not a url');
  });
});

describe('findPageIndex', () => {
  const pages = [{ url: null }, { url: 'https://a.com/x?id=1' }];

  it('finds a page despite fragment and tracking noise', () => {
    expect(findPageIndex({ pages, url: 'https://a.com/x?id=1&utm_campaign=z#s' })).toBe(1);
  });

  it('does not merge a different query', () => {
    expect(findPageIndex({ pages, url: 'https://a.com/x?id=2' })).toBe(-1);
  });
});

describe('sameSite', () => {
  it('is the origin, whatever the path', () => {
    expect(sameSite({ a: 'https://a.com/', b: 'https://a.com/pricing?x=1#top' })).toBe(true);
    expect(sameSite({ a: 'https://a.com/', b: 'https://docs.a.com/' })).toBe(false);
    expect(sameSite({ a: 'https://a.com/', b: 'http://a.com/' })).toBe(false);
  });

  it('never calls two uploads one site: they have no origin of their own', () => {
    expect(sameSite({ a: '/u/abc', b: '/u/abc' })).toBe(false);
    expect(sameSite({ a: null, b: null })).toBe(false);
  });
});

describe('siteCommentsFor', () => {
  const target = { selector: 'header nav', tag: 'nav', markdown: '<nav>' };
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
    target,
    scope: 'site',
    ...over,
  });
  const ids = (pages: { url: string | null; ops: CommentOp[] }[], current: number) =>
    siteCommentsFor({ pages, current }).map((m) => `${m.pageIdx}:${m.op.id}`);

  it('brings site-wide comments over from the other pages of the same origin', () => {
    const pages = [
      { url: 'https://a.com/', ops: [comment({ id: 'home' })] },
      { url: 'https://a.com/pricing', ops: [comment({ id: 'pricing' })] },
      { url: 'https://b.com/', ops: [comment({ id: 'other-site' })] },
    ];
    expect(ids(pages, 1)).toEqual(['0:home']);
    expect(ids(pages, 0)).toEqual(['1:pricing']);
    expect(ids(pages, 2)).toEqual([]);
  });

  it('leaves behind a pin dropped on bare page, since every page has a <body>', () => {
    const bare = { selector: 'body', tag: 'body', markdown: '' };
    const pages = [
      { url: 'https://a.com/', ops: [comment({ id: 'bare', target: bare })] },
      { url: 'https://a.com/pricing', ops: [] },
    ];
    expect(ids(pages, 1)).toEqual([]);
  });

  it('leaves behind what is page-only, unanchored, a reply or already closed', () => {
    const pages = [
      {
        url: 'https://a.com/',
        ops: [
          comment({ id: 'page-only', scope: undefined }),
          comment({ id: 'explicit-page', scope: 'page' }),
          comment({ id: 'no-anchor', target: undefined }),
          comment({ id: 'reply', parentId: 'page-only' }),
          comment({ id: 'done', status: 'resolved' }),
          comment({ id: 'dropped', status: 'dismissed' }),
          comment({ id: 'kept', status: 'in_progress' }),
        ],
      },
      { url: 'https://a.com/about', ops: [] },
    ];
    expect(ids(pages, 1)).toEqual(['0:kept']);
  });

  it('counts the replies the thread has on its own page', () => {
    const pages = [
      { url: 'https://a.com/', ops: [comment({}), comment({ id: 'r1', parentId: 'c1', scope: undefined })] },
      { url: 'https://a.com/about', ops: [] },
    ];
    expect(siteCommentsFor({ pages, current: 1 })[0]?.replies).toBe(1);
  });
});
