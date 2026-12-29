import { describe, expect, test } from 'bun:test';
import { smartQuotes } from './smart-quotes';

describe('smartQuotes', () => {
  test('curls prose, entities included', () => {
    expect(smartQuotes(`<p>It's "free", they said (&quot;really&quot;). Don&#39;t.</p>`)).toBe(
      '<p>It’s “free”, they said (“really”). Don’t.</p>',
    );
  });

  test('a quote beside an inline tag faces the right way', () => {
    expect(smartQuotes(`<p>"<em>Yes</em>" and <a href="/x">Superflow</a>'s</p>`)).toBe(
      '<p>“<em>Yes</em>” and <a href="/x">Superflow</a>’s</p>',
    );
  });

  // Curling any of these breaks a command, a script or structured data without failing the build.
  test.each([
    `<a title="it's > that" href='/x'>x</a>`,
    `<script type="application/ld+json">{"q":"what's"}</script>`,
    `<pre><code>curl -d '{"a":1}'</code></pre>`,
    `<code>it's "raw"</code>`,
    `<!-- don't -->`,
  ])('leaves %s alone', (html) => {
    expect(smartQuotes(html)).toBe(html);
  });
});
