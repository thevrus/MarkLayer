/** The plain pages the worker serves itself: sign-in confirmation, the unlock form, a refusal. */

export const HTML_HEADERS = {
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'no-store',
  // A sign-in token sits in that page's URL; nothing it links to should learn it.
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex',
} as const;

/** For text and attribute values in HTML; `escapeXml` in og-svg.ts is for SVG, which needs the quote forms too. */
export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

// Same picture, type and palette as the emails (packages/emails/src/Layout.tsx), so the page reads as the email's next step.
const STYLE = `
:root{--bg:#fff;--fg:#1a1a1a;--muted:#4d4d4d;--faint:#595959;--line:#858585;--btn:#1a1a1a;--btn-hover:#333;--btn-fg:#fff;color-scheme:light dark}
@media (prefers-color-scheme:dark){:root{--bg:#111110;--fg:#e8e5e0;--muted:#b5b1ab;--faint:#a5a19b;--line:#6f6c66;--btn:#e8e5e0;--btn-hover:#d4d0ca;--btn-fg:#111}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--fg);font:1.0625rem/1.6 Arial,Helvetica,sans-serif;-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale}
main{max-width:480px;margin:0 auto;padding:clamp(24px,10vh,96px) 24px 40px}
.mark{display:block;width:100%;height:auto;aspect-ratio:432/227;border-radius:12px;background:#4a5885;color:#fff;font-weight:700}
h1{margin:36px 0 12px;font-size:min(2rem,17vw);line-height:1.22;font-weight:400;letter-spacing:-0.02em;text-wrap:balance}
p{margin:0 0 28px;color:var(--muted);text-wrap:pretty}
button,.btn{display:inline-block;border:0;border-radius:8px;padding:16px 28px;background:var(--btn);color:var(--btn-fg);font-family:inherit;font-size:1rem;line-height:1.25;font-weight:700;white-space:nowrap;text-decoration:none;cursor:pointer;transition:transform 160ms cubic-bezier(0.23,1,0.32,1),background-color 160ms ease}
@media (hover:hover) and (pointer:fine){button:hover,.btn:hover{background:var(--btn-hover)}}
button:active,.btn:active{transform:scale(0.97)}
button:disabled{opacity:.6;cursor:default;transform:none}
@media (prefers-reduced-motion:reduce){button:active,.btn:active{transform:none}}
button:focus-visible,.btn:focus-visible{outline:2px solid var(--fg);outline-offset:2px}
small{display:block;margin-top:32px;font-size:.9375rem;line-height:1.55;color:var(--faint);text-wrap:pretty}
small a{color:inherit;text-underline-position:from-font;text-decoration-thickness:from-font}
small a:focus-visible{outline:2px solid var(--fg);outline-offset:2px;border-radius:2px}
form.stack{display:flex;flex-wrap:wrap;gap:8px}
input{flex:1 1 10em;min-width:0;border:1px solid var(--line);border-radius:8px;padding:15px 14px;background:var(--bg);color:var(--fg);font-family:inherit;font-size:1rem;line-height:1.25}
input::placeholder{color:var(--faint);opacity:1}
input:focus-visible{outline:2px solid var(--fg);outline-offset:1px}
p.alert{color:var(--fg);font-weight:700}
`;

// A second click re-posts a single-use token and lands a good sign-in on "expired". Disabled a tick
// late so the first submit still goes out, and undone when Back restores the page.
const SUBMIT_ONCE = `<script>
addEventListener('submit',e=>setTimeout(()=>{e.submitter&&(e.submitter.disabled=true)}));
addEventListener('pageshow',e=>{if(e.persisted)for(const b of document.querySelectorAll('button'))b.disabled=false});
</script>`;

export function page({ title, body }: { title: string; body: string }): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>${STYLE}</style></head><body><main><picture><source srcset="/og.jpg" media="(prefers-reduced-motion:reduce)"><img class="mark" src="/email-header.gif" alt="MarkLayer: annotate any website" width="432" height="227"></picture>${body}</main>${SUBMIT_ONCE}</body></html>`;
}
