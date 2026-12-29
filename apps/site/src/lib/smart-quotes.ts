/** Text in these is quoted verbatim or is not prose. */
const VERBATIM = /^<(script|style|pre|code|kbd|samp|textarea)\b/i;
const INLINE = /^<\/?(a|b|code|em|i|kbd|mark|s|small|span|strong|sub|sup)\b/i;
const TOKEN =
  /<(script|style|pre|code|kbd|samp|textarea)\b[\s\S]*?<\/\1>|<!--[\s\S]*?-->|<(?:[^>"']|"[^"]*"|'[^']*')*>|[^<]+/gi;
const QUOTE = /&quot;|&#34;|&#39;|["']/g;
/** What a quote opens after: a space, a bracket or a dash. */
const OPENS = /[\s([{\u2013\u2014/]$/;

/**
 * Curl the straight quotes in a rendered page's prose, leaving tags and code alone. Done once on the
 * HTML because the copy comes from Markdown, frontmatter, JSON and templates, and only the first of
 * those has a smart-punctuation option.
 */
export function smartQuotes(html: string): string {
  // What the last text ended with, so a quote right after an inline tag still knows which way it faces.
  let before = ' ';
  return html.replace(TOKEN, (token) => {
    if (VERBATIM.test(token)) {
      before = 'x';
      return token;
    }
    if (token.startsWith('<')) {
      if (!INLINE.test(token)) before = ' ';
      return token;
    }
    const out = token.replace(QUOTE, (quote, at: number) => {
      const opens = OPENS.test(at === 0 ? before : token.slice(0, at));
      const double = quote === '"' || quote === '&quot;' || quote === '&#34;';
      if (double) return opens ? '\u201c' : '\u201d';
      return opens ? '\u2018' : '\u2019';
    });
    before = token.slice(-1);
    return out;
  });
}
