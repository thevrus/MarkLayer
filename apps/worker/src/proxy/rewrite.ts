import { hostedFilePath, hostedPagePath } from '@marklayer/brand/links';
import { CHALLENGE_PATH } from './challenge';
import { decodeAttr, encodeAttr } from './html-attr';
import { fetchShimScript, hostedFetchShimScript } from './inject/fetch-shim';
import { redirectGuardScript } from './inject/redirect-guard';
import { hostedStampScript, stampScript } from './inject/stamp';
import { pxTarget } from './px-path';

// URL schemes that must never be routed through the proxy (non-fetchable or in-page).
const SKIP_SCHEME = /^(data:|blob:|javascript:|mailto:|tel:|about:|#)/i;

/** Compiled once — `rewriteUrl` runs per attribute while streaming the page. */
const ABSOLUTE_SCHEME = /^[a-z][a-z0-9+.-]*:/i;

/** Root-relative `url(/...)` in CSS, routed through the sub-resource proxy at `px`. */
export function rewriteCssUrls({ css, px }: { css: string; px: string }): string {
  return css.replace(/url\(\s*(['"]?)\/(?!\/)/g, (_, quote) => `url(${quote}${px}/`);
}

/** Where a page's own URLs are sent: the one thing that differs between a proxied page and an uploaded one. */
export interface UrlRouting {
  /**
   * The stamp, the fetch shim, `<base>` and a proxied page's redirect guard, which open the injected head. The stamp's
   * `replaceState` resolves against the document URL, so it has to run before `<base>` lands.
   */
  head: string;
  /** The address to load `value` from instead, or null to leave it as written. */
  url: (value: string) => string | null;
  css: (css: string) => string;
  /** Whether `<a href>` is routed too. A proxied page's links keep the target's own address for `ml-navigate`. */
  anchors: boolean;
}

/** A proxied page: its same-origin sub-resources (absolute, protocol-relative, or relative) come back through `/px`. */
export function proxyRouting({ baseUrl, selfOrigin }: { baseUrl: URL; selfOrigin: string }): UrlRouting {
  const origin = baseUrl.origin;
  const host = baseUrl.host;
  const px = `${selfOrigin}/px/${pxTarget(baseUrl)}`;
  const url = (val: string): string | null => {
    const v = val.trim();
    if (!v || SKIP_SCHEME.test(v)) return null;
    if (v.startsWith(`${selfOrigin}/px/`)) return null; // already proxied
    if (v.startsWith(`${origin}/`)) return `${px}${v.slice(origin.length)}`;
    if (v.startsWith(`//${host}/`)) return `${px}${v.slice(host.length + 2)}`;
    // Absolute URLs that don't even mention the target host are cross-origin —
    // skip the WHATWG parse (third-party CDN URLs dominate on real pages, and
    // this runs per attribute while streaming the rewritten HTML).
    if ((ABSOLUTE_SCHEME.test(v) || v.startsWith('//')) && !v.includes(host)) return null;
    // Root-relative paths are the common case on real pages and resolve to
    // exactly this, so answer them with string work rather than a URL parse.
    if (v.startsWith('/') && !v.startsWith('//')) return `${px}${v}`;
    // Resolve the remaining relative URLs against the target base and proxy same-host ones.
    // Required for ES-module scripts (and any [crossorigin] resource): they are always fetched
    // in CORS mode, so loading them cross-origin from the target is blocked. <base href> alone
    // leaves them on the target origin — they must come back through the same-origin proxy.
    try {
      const u = new URL(v, baseUrl);
      if ((u.protocol === 'http:' || u.protocol === 'https:') && u.host === host) {
        // An http page linking its own https asset keeps https; nothing here downgrades.
        const prefix = u.protocol === 'https:' ? `${selfOrigin}/px/${host}` : px;
        return `${prefix}${u.pathname}${u.search}`;
      }
    } catch {
      // not a resolvable URL — leave it for <base href> to handle
    }
    return null;
  };
  return {
    head: [
      stampScript({ origPath: baseUrl.pathname + baseUrl.search }),
      fetchShimScript({ selfOrigin, baseUrl }),
      `<base href="${origin}/">`,
      redirectGuardScript({ selfOrigin, baseUrl }),
    ].join(''),
    url,
    css: (css) => rewriteCssUrls({ css, px }),
    anchors: false,
  };
}

/**
 * The file at `path` in upload `id`, served at its own address under `/h/<id>`. `<base>` is its
 * folder, so only a root-relative URL needs moving: `/` is the upload's root, not the app's.
 * Not moved: root-relative `import`s inside JS, string-form CSS `@import`, and HTML a script fetches.
 */
export function hostedRouting({ id, path, selfOrigin }: { id: string; path: string; selfOrigin: string }): UrlRouting {
  const root = hostedPagePath(id);
  const folder = path.slice(0, path.lastIndexOf('/') + 1);
  // Relative URLs resolve from the folder the file sits in, whatever spelling of it was requested.
  const base = new URL(`${hostedFilePath({ id, path: folder.slice(0, -1) })}/`, selfOrigin);
  const url = (val: string): string | null => {
    const v = val.trim();
    return v.startsWith('/') && !v.startsWith('//') ? `${root}${v}` : null;
  };
  return {
    head: [
      hostedStampScript,
      hostedFetchShimScript({ root }),
      `<base href="${encodeAttr(base.pathname).replaceAll('"', '%22')}">`,
    ].join(''),
    url,
    css: (css) => rewriteCssUrls({ css, px: root }),
    anchors: true,
  };
}

/** The HTMLRewriter pipeline for one page, with `inject` as the block it opens the document with. */
export function pageRewriter({ inject, routing }: { inject: string; routing: UrlRouting }): HTMLRewriter {
  const rewriteUrl = routing.url;

  let injected = false;
  const styleParts: string[] = [];
  const scriptParts: string[] = [];
  return (
    new HTMLRewriter()
      .on('head', {
        element(el) {
          el.prepend(inject, { html: true });
          injected = true;
        },
      })
      .on('body', {
        element(el) {
          if (!injected) {
            el.prepend(inject, { html: true });
            injected = true;
          }
        },
      })
      // `head` and `body` are the only injection points, and a document served as
      // text/html with neither — a bare fragment, an XML or RSS body, a
      // hand-written error page — came through unmarked, so the viewer called a
      // page that rendered perfectly well a failure. The document's end is the one
      // hook guaranteed to fire whatever the markup turns out to be.
      .onDocument({
        end(end) {
          if (injected) return;
          end.append(inject, { html: true });
          injected = true;
        },
      })
      .on('*', {
        element(el) {
          // Leave anchor/area hrefs on the target origin — link clicks flow through
          // ml-navigate → navigateTo, which needs the real target URL, not a proxied one.
          const isAnchor = !routing.anchors && (el.tagName === 'a' || el.tagName === 'area');
          for (const attr of ['src', 'href', 'action', 'poster']) {
            if (isAnchor && attr === 'href') continue;
            const val = el.getAttribute(attr);
            if (!val) continue;
            const rewritten = rewriteUrl(decodeAttr(val));
            if (rewritten) el.setAttribute(attr, encodeAttr(rewritten));
          }
          const style = el.getAttribute('style');
          if (style?.includes('url(')) {
            el.setAttribute('style', routing.css(style));
          }
        },
      })
      .on('[srcset]', {
        element(el) {
          const raw = el.getAttribute('srcset');
          if (!raw) return;
          const srcset = decodeAttr(raw);
          const rewritten = srcset
            .split(',')
            .map((entry) => {
              const trimmed = entry.trim();
              const idx = trimmed.search(/\s/);
              if (idx === -1) return rewriteUrl(trimmed) || trimmed;
              const u = trimmed.slice(0, idx);
              return (rewriteUrl(u) || u) + trimmed.slice(idx);
            })
            .join(', ');
          if (rewritten !== srcset) el.setAttribute('srcset', encodeAttr(rewritten));
        },
      })
      // Strip SRI (fails on proxied resources) and nonce (blocks injected scripts)
      .on('[integrity]', {
        element(el) {
          el.removeAttribute('integrity');
        },
      })
      .on('[nonce]', {
        element(el) {
          el.removeAttribute('nonce');
        },
      })
      // Strip CSP meta tags that block framing, and turn a firewall's challenge
      // redirect into a message the viewer can explain (following it only lands
      // on a CAPTCHA we cannot answer).
      .on('meta[http-equiv]', {
        element(el) {
          const equiv = (el.getAttribute('http-equiv') || '').toLowerCase();
          if (equiv === 'content-security-policy') {
            el.remove();
            return;
          }
          if (equiv !== 'refresh') return;
          // Left in place it would navigate the iframe to a CAPTCHA we cannot
          // answer; the viewer has already been told why the page is empty.
          if (CHALLENGE_PATH.test(el.getAttribute('content') || '')) el.remove();
        },
      })
      .on('script[src*="/cdn-cgi/"]', {
        element(el) {
          el.remove();
        },
      })
      .on('script:not([src])', {
        text(chunk) {
          scriptParts.push(chunk.text);
          if (chunk.lastInTextNode) {
            const buf = scriptParts.join('');
            chunk.replace(buf.includes('cdn-cgi') ? '' : buf, { html: true });
            scriptParts.length = 0;
          } else {
            chunk.replace('');
          }
        },
      })
      .on('style', {
        text(chunk) {
          styleParts.push(chunk.text);
          if (chunk.lastInTextNode) {
            const buf = styleParts.join('');
            chunk.replace(routing.css(buf), { html: true });
            styleParts.length = 0;
          } else {
            chunk.replace('');
          }
        },
      })
  );
}
