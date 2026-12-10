import { beforeEach, describe, expect, test } from 'bun:test';
import { findQuote, quoteContext } from './text-quote';

function root(html: string): HTMLElement {
  document.body.innerHTML = `<main>${html}</main>`;
  const el = document.querySelector('main');
  if (!el) throw new Error('no root');
  return el;
}

const found = (range: Range | null) => range?.toString() ?? null;

describe('findQuote', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  test('finds a quote that occurs once, whatever the context says', () => {
    const el = root('<p>Ship the release on Friday.</p>');
    expect(found(findQuote({ root: el, exact: 'release', quote: { prefix: 'zzz', suffix: 'zzz' } }))).toBe('release');
  });

  test('tells two occurrences apart by the text after them', () => {
    const el = root('<p>Save draft. Save and publish.</p>');
    const range = findQuote({ root: el, exact: 'Save', quote: { prefix: 'draft.', suffix: 'andpublish' } });
    expect(found(range)).toBe('Save');
    expect(range?.startOffset).toBe(12);
  });

  test('refuses to pick between occurrences with the same context', () => {
    const el = root('<p>Buy now</p><p>Buy now</p>');
    expect(findQuote({ root: el, exact: 'Buy', quote: { prefix: '', suffix: 'now' } })).toBeNull();
  });

  test('refuses when no occurrence matches the stored context at all', () => {
    const el = root('<p>alpha beta</p><p>gamma beta</p>');
    expect(findQuote({ root: el, exact: 'beta', quote: { prefix: 'xyz', suffix: 'qrs' } })).toBeNull();
  });

  test('finds nothing when the words are gone', () => {
    const el = root('<p>Totally different copy</p>');
    expect(findQuote({ root: el, exact: 'release', quote: { prefix: '', suffix: '' } })).toBeNull();
  });

  test('spans inline markup and ignores the line breaks a selection string adds', () => {
    const el = root('<p>Read the <b>full</b> terms</p><p>today</p>');
    expect(found(findQuote({ root: el, exact: 'the full terms\n\ntoday', quote: { prefix: '', suffix: '' } }))).toBe(
      'the full termstoday',
    );
  });

  test('skips script text, which no reader selected', () => {
    const el = root('<script>var price = 10;</script><p>price</p>');
    expect(found(findQuote({ root: el, exact: 'price', quote: { prefix: 'zz', suffix: 'zz' } }))).toBe('price');
  });
});

describe('quoteContext', () => {
  test('reads the text either side of a range, across elements, without whitespace', () => {
    root('<p>The quick brown</p><p>fox <i>jumps</i> over</p>');
    const i = document.querySelector('i')?.firstChild;
    if (!i) throw new Error('no text');
    const range = document.createRange();
    range.setStart(i, 0);
    range.setEnd(i, 5);
    expect(quoteContext({ root: document.body, head: range, tail: range })).toEqual({
      prefix: 'Thequickbrownfox',
      suffix: 'over',
    });
  });

  test('round-trips: the stored context picks the same occurrence back out', () => {
    const el = root('<p>Save draft. Save and publish.</p>');
    const text = el.querySelector('p')?.firstChild;
    if (!text) throw new Error('no text');
    const range = document.createRange();
    range.setStart(text, 12);
    range.setEnd(text, 16);
    const quote = quoteContext({ root: el, head: range, tail: range });
    expect(findQuote({ root: el, exact: 'Save', quote })?.startOffset).toBe(12);
  });

  test('counts an emoji before the selection as the two units the text is sliced in', () => {
    const el = root('<p>😀😀😀😀 Save draft. Save and publish.</p>');
    const text = el.querySelector('p')?.firstChild;
    if (!text) throw new Error('no text');
    const range = document.createRange();
    range.setStart(text, 21);
    range.setEnd(text, 25);
    const quote = quoteContext({ root: el, head: range, tail: range });
    expect(quote.suffix).toBe('andpublish.');
    expect(findQuote({ root: el, exact: 'Save', quote })?.startOffset).toBe(21);
  });

  test('never lets context from outside the anchored element pick a later occurrence', () => {
    root(
      '<h2>Plans today.</h2><p>Buy now and save on everything in the store today. Buy now and save on everything in the store today. Buy later.</p>',
    );
    const p = document.querySelector('p');
    const text = p?.firstChild;
    if (!p || !text) throw new Error('no text');
    const range = document.createRange();
    range.setStart(text, 0);
    range.setEnd(text, 3);
    const quote = quoteContext({ root: p, head: range, tail: range });
    // Both occurrences share their following text, so the honest answer is none.
    expect(findQuote({ root: p, exact: 'Buy', quote })).toBeNull();
  });
});
