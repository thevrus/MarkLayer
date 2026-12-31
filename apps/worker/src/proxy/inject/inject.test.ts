import { describe, expect, test } from 'bun:test';
import { FRAME_MESSAGE, type FrameMessage, frameMessageSchema, hasFrameMarker } from '../../../shared/frame-protocol';
import { fakeEnv } from '../../test-env';
import type { FetchedPage } from '../fetch';
import { proxyRouting } from '../rewrite';
import { injectedHead } from '.';
import { hostedFetchShimScript } from './fetch-shim';
import { linksScript } from './links';
import { signInGuardScript } from './sign-in';

const SELF = 'https://marklayer.test';

const page = (over: Partial<FetchedPage> = {}): FetchedPage => ({
  status: 200,
  contentType: 'text/html',
  finalUrl: 'https://example.com/a',
  stream: null,
  via: 'direct',
  challenged: false,
  firewall: null,
  egressIp: null,
  refreshTo: null,
  ...over,
});

/** Runs the real injected scripts, in order, against the few browser objects they touch. */
function run({ resp = page(), url = 'https://example.com/a' }: { resp?: FetchedPage; url?: string } = {}) {
  const posted: Array<{ message: unknown; target: string }> = [];
  const windowListeners = new Map<string, (e: object) => void>();
  const fetched: string[] = [];
  const dataset: Record<string, string> = {};
  class FakeElement {
    attrs: Record<string, string> = {};
    setAttribute(name: string, value: string) {
      this.attrs[name] = value;
    }
  }
  /** `src` and `srcset` as the platform declares them: accessors on the prototype. */
  class FakeSource extends FakeElement {
    #srcset = '';
    get srcset() {
      return this.#srcset;
    }
    set srcset(value: string) {
      this.#srcset = value;
    }
  }
  class FakeImage extends FakeSource {
    #src = '';
    get src() {
      return this.#src;
    }
    set src(value: string) {
      this.#src = value;
    }
  }
  const fakeWindow = {
    parent: { postMessage: (message: unknown, target: string) => posted.push({ message, target }) },
    addEventListener: (type: string, listener: (e: object) => void) => windowListeners.set(type, listener),
    fetch: (input: string) => fetched.push(input),
    Element: FakeElement,
    HTMLImageElement: FakeImage,
    HTMLSourceElement: FakeSource,
  };
  const fakeDocument = { documentElement: { dataset }, addEventListener: () => {}, baseURI: new URL('/', url).href };
  const fakeHistory = { replaceState: () => {}, pushState: () => {} };
  class FakeXhr {
    open() {}
  }
  const routing = proxyRouting({ baseUrl: new URL(url), selfOrigin: SELF });
  const html = injectedHead({ resp, routing, selfOrigin: SELF, env: fakeEnv() });
  for (const [, body] of html.matchAll(/<script>(.*?)<\/script>/gs)) {
    new Function('window', 'document', 'history', 'navigator', 'location', 'XMLHttpRequest', body ?? '')(
      fakeWindow,
      fakeDocument,
      fakeHistory,
      {},
      { href: `${SELF}/a`, origin: SELF },
      FakeXhr,
    );
  }
  const press = (target: object) =>
    windowListeners.get('keydown')?.({
      key: 'k',
      code: 'KeyK',
      metaKey: false,
      ctrlKey: true,
      shiftKey: false,
      altKey: false,
      composedPath: () => [target],
    });
  return { posted, fakeWindow, fetched, dataset, press };
}

const parsed = (message: unknown): FrameMessage => frameMessageSchema.parse(message);
const typesOf = (posted: Array<{ message: unknown }>) => posted.map(({ message }) => parsed(message).type);

describe('the injected block', () => {
  test('stamps the marker the frame protocol reads', () => {
    const { dataset } = run();
    expect(hasFrameMarker({ documentElement: { dataset } })).toBe(true);
  });

  test('the marker survives the page swapping out its own <html> element', () => {
    // A self-unpacking export (Claude's HTML download) replaces documentElement once it has unpacked.
    const { fakeWindow } = run();
    expect(hasFrameMarker({ documentElement: { dataset: {} }, defaultView: fakeWindow })).toBe(true);
  });

  test('a page that arrived posts ml-ready and no refusal', () => {
    expect(typesOf(run().posted)).toEqual(['ml-ready']);
  });

  test('a refused page tells the viewer why before it says ready', () => {
    const { posted } = run({ resp: page({ challenged: true, firewall: 'siteground', egressIp: '203.0.113.1' }) });
    expect(typesOf(posted)).toEqual(['ml-blocked', 'ml-ready']);
    // The shape today's Viewer reads, field for field.
    expect(posted[0]?.message).toEqual({
      type: 'ml-blocked',
      reason: 'firewall',
      status: 200,
      via: 'direct',
      ip: '203.0.113.1',
      firewall: 'siteground',
    });
  });

  test('nothing is posted to anyone but the viewer', () => {
    const { posted, press } = run({ resp: page({ status: 500 }) });
    press({ nodeType: 1, tagName: 'DIV' });
    expect(posted.length).toBeGreaterThan(2);
    expect(new Set(posted.map(({ target }) => target))).toEqual(new Set([SELF]));
  });

  test.each([
    ['an input', { nodeType: 1, tagName: 'INPUT' }, true],
    ['a textarea', { nodeType: 1, tagName: 'TEXTAREA' }, true],
    ['a select', { nodeType: 1, tagName: 'SELECT' }, true],
    ['a contenteditable', { nodeType: 1, tagName: 'DIV', isContentEditable: true }, true],
    ['a plain element', { nodeType: 1, tagName: 'DIV', isContentEditable: false }, false],
    ['the document', { nodeType: 9 }, false],
  ])('a key aimed at %s', (_, target, editable) => {
    const { posted, press } = run();
    press(target);
    expect(parsed(posted.at(-1)?.message)).toMatchObject({ type: 'ml-key', phase: 'keydown', key: 'k', editable });
  });

  test("an http page's calls go out over http, an https page's as they always did", () => {
    const http = run({ url: 'http://plain.example/a' });
    http.fakeWindow.fetch('http://other.example/x');
    http.fakeWindow.fetch('/api2/y');
    expect(http.fetched).toEqual([`${SELF}/px/http/other.example/x`, `${SELF}/px/http/plain.example/api2/y`]);

    const https = run();
    https.fakeWindow.fetch('http://other.example/x');
    https.fakeWindow.fetch('/api2/y');
    expect(https.fetched).toEqual([`${SELF}/px/other.example/x`, `${SELF}/px/example.com/api2/y`]);
  });

  test("the page's own /api and /s calls reach its host, not MarkLayer", () => {
    const { fakeWindow, fetched } = run();
    fakeWindow.fetch('/api/x');
    fakeWindow.fetch('/s/y');
    expect(fetched).toEqual([`${SELF}/px/example.com/api/x`, `${SELF}/px/example.com/s/y`]);
  });

  test("an image a script loads from the page's host comes back through /px, others stay direct", () => {
    // A WebGL texture drawn from a cross-origin image taints the canvas and never uploads (#9).
    const { fakeWindow } = run();
    const set = (src: string) => {
      const img = new fakeWindow.HTMLImageElement();
      img.src = src;
      return img.src;
    };
    expect(set('/_astro/card.webp')).toBe(`${SELF}/px/example.com/_astro/card.webp`);
    expect(set('https://example.com/b.png?v=1')).toBe(`${SELF}/px/example.com/b.png?v=1`);
    expect(set('https://cdn.other.example/c.png')).toBe('https://cdn.other.example/c.png');
    expect(set('data:image/png;base64,AA==')).toBe('data:image/png;base64,AA==');
    // Clearing an image fetches nothing; it must not become a request for the page.
    expect(set('')).toBe('');
  });

  test('a lazy-loader setting src or srcset by attribute is routed the same way', () => {
    const { fakeWindow } = run();
    const img = new fakeWindow.HTMLImageElement();
    img.setAttribute('src', '/a.png');
    img.setAttribute('srcset', '/a.png 1x, https://cdn.other.example/b.png 2x, /c.png');
    img.setAttribute('alt', '/not-a-url');
    expect(img.attrs).toEqual({
      src: `${SELF}/px/example.com/a.png`,
      srcset: `${SELF}/px/example.com/a.png 1x, https://cdn.other.example/b.png 2x, ${SELF}/px/example.com/c.png`,
      alt: '/not-a-url',
    });

    img.setAttribute('srcset', 'data:image/avif;base64,AAAA 1x, /w_300,h_200/a.png 2x');
    expect(img.attrs.srcset).toBe(`data:image/avif;base64,AAAA 1x, ${SELF}/px/example.com/w_300,h_200/a.png 2x`);

    const source = new fakeWindow.HTMLSourceElement();
    source.srcset = '/d.avif 360w';
    source.setAttribute('src', '/clip.mp4');
    expect(source.srcset).toBe(`${SELF}/px/example.com/d.avif 360w`);
    // Media is not images: what /px does with a video stream is a separate question.
    expect(source.attrs).toEqual({ src: '/clip.mp4' });

    const div = new fakeWindow.Element();
    div.setAttribute('src', '/x');
    expect(div.attrs).toEqual({ src: '/x' });
  });

  test("an uploaded page's script-set images stay under its root, blob: URLs untouched", () => {
    let lastSrc = '';
    class FakeImage {
      set src(value: string) {
        lastSrc = value;
      }
    }
    const body = hostedFetchShimScript({ root: '/h/abc' }).replace(/^<script>|<\/script>$/g, '');
    new Function('window', 'document', 'location', 'XMLHttpRequest', body)(
      { HTMLImageElement: FakeImage },
      { baseURI: `${SELF}/h/abc/index.html` },
      { origin: SELF },
      class {
        open() {}
      },
    );
    const set = (src: string) => {
      const img = new FakeImage();
      img.src = src;
      return lastSrc;
    };
    expect(set('/tex.png')).toBe('/h/abc/tex.png');
    expect(set(`blob:${SELF}/0b7a`)).toBe(`blob:${SELF}/0b7a`);
    expect(set('')).toBe('');
  });

  test('a call already rewritten to /px is left alone', () => {
    const { fakeWindow, fetched } = run();
    fakeWindow.fetch('/px/example.com/a.css');
    expect(fetched).toEqual(['/px/example.com/a.css']);
  });
});

describe('linksScript', () => {
  /** Installs the script, then clicks one link with a given `href` attribute and resolved `.href`. */
  function click({ raw, resolved }: { raw: string; resolved: string }) {
    let onClick: (e: object) => void = () => {};
    const posted: unknown[] = [];
    const scrolled: string[] = [];
    const target = { id: 'pricing', scrollIntoView: () => scrolled.push('pricing') };
    const fakeDocument = {
      addEventListener: (_type: string, listener: (e: object) => void) => {
        onClick = listener;
      },
      getElementById: (id: string) => (id === target.id ? target : null),
      getElementsByName: () => [],
      body: target,
    };
    const fakeWindow = { parent: { postMessage: (message: unknown) => posted.push(message) } };
    new Function('window', 'document', linksScript({ selfOrigin: SELF }).replace(/<\/?script>/g, ''))(
      fakeWindow,
      fakeDocument,
    );
    let prevented = false;
    const anchor = { href: resolved, getAttribute: () => raw };
    onClick({
      target: { closest: () => anchor },
      preventDefault: () => {
        prevented = true;
      },
      stopPropagation: () => {},
    });
    return { posted, scrolled, prevented };
  }

  // `<base>` points at the target's root, so `#pricing` resolves to another document; following it leaves the page.
  test('scrolls to a same-page anchor instead of navigating the room away', () => {
    const { posted, scrolled, prevented } = click({ raw: '#pricing', resolved: 'https://example.com/#pricing' });
    expect(posted).toEqual([]);
    expect(scrolled).toEqual(['pricing']);
    expect(prevented).toBe(true);
  });

  test('hands any other link to the viewer', () => {
    const { posted } = click({ raw: '/about', resolved: 'https://example.com/about' });
    expect(posted).toEqual([{ type: FRAME_MESSAGE.navigate, url: 'https://example.com/about' }]);
  });
});

describe('signInGuardScript', () => {
  function install() {
    const listeners = new Map<string, (e: object) => void>();
    const appended: Array<{ textContent: string }> = [];
    const fakeDocument = {
      addEventListener: (type: string, listener: (e: object) => void) => listeners.set(type, listener),
      createElement: () => ({
        style: {},
        setAttribute: () => {},
        textContent: '',
        isConnected: false,
        remove: () => {},
      }),
      documentElement: { appendChild: (el: { textContent: string }) => appended.push(el) },
    };
    const body = signInGuardScript().replace(/<\/?script>/g, '');
    new Function('document', 'setTimeout', 'clearTimeout', body)(
      fakeDocument,
      () => 0,
      () => {},
    );
    return { listeners, appended };
  }

  test('a password field cannot keep focus', () => {
    const { listeners, appended } = install();
    let blurred = false;
    const field = { tagName: 'INPUT', type: 'Password', blur: () => (blurred = true) };
    listeners.get('focusin')?.({ composedPath: () => [field], target: field });
    expect(blurred).toBe(true);
    expect(appended).toHaveLength(1);
  });

  test('an email field is left alone', () => {
    const { listeners, appended } = install();
    let blurred = false;
    const field = { tagName: 'INPUT', type: 'email', blur: () => (blurred = true) };
    listeners.get('focusin')?.({ composedPath: () => [field], target: field });
    expect(blurred).toBe(false);
    expect(appended).toHaveLength(0);
  });

  test.each([
    ['holding a password', true],
    ['without one', false],
  ])('a form %s', (_, hasPassword) => {
    const { listeners } = install();
    let prevented = false;
    listeners.get('submit')?.({
      target: { querySelector: () => (hasPassword ? {} : null) },
      preventDefault: () => (prevented = true),
      stopImmediatePropagation: () => {},
    });
    expect(prevented).toBe(hasPassword);
  });
});
