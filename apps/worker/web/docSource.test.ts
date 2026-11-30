import { describe, expect, it } from 'bun:test';
import { bytesUrl, frameSrc, linkTarget, liveRoomUrl } from './docSource';

const origin = 'https://marklayer.app';

describe('document source', () => {
  it('reads an uploaded file straight from this origin', () => {
    expect(bytesUrl({ url: '/f/V1StGXR8Z5jdHi6BmyTaa', origin })).toBe('/f/V1StGXR8Z5jdHi6BmyTaa');
  });

  it('sends a remote document through the proxy', () => {
    expect(bytesUrl({ url: 'https://example.com/a.pdf', origin })).toBe(
      'https://marklayer.app/proxy?url=https%3A%2F%2Fexample.com%2Fa.pdf&raw=1',
    );
  });

  it('frames an upload with the viewer and a remote url with the proxy', () => {
    // The proxy is what decides a remote url is a document at all, and redirects
    // to the viewer; an upload has no url for it to fetch, so it skips that hop.
    expect(frameSrc({ url: '/f/V1StGXR8Z5jdHi6BmyTaa' })).toBe('/doc?url=%2Ff%2FV1StGXR8Z5jdHi6BmyTaa');
    expect(frameSrc({ url: 'https://example.com/a.png' })).toBe('/proxy?url=https%3A%2F%2Fexample.com%2Fa.png');
  });

  it('refuses to read any other same-origin path directly', () => {
    // Each of these would make the viewer fetch something it must never fetch.
    for (const url of ['/f/../../api/openapi.json', '/api/openapi.json', '/f/short', '/f/V1StGXR8Z5jdHi6BmyTaa/x']) {
      expect(bytesUrl({ url, origin }).startsWith('https://marklayer.app/proxy?')).toBe(true);
    }
  });
});

describe('liveRoomUrl', () => {
  it("writes the room in the extension's `#ant=<width>=<id>` format, replacing the page's own hash", () => {
    // The extension joins only on this exact shape; anything else opens the live page with no annotations.
    expect(liveRoomUrl({ url: 'https://example.com/a?b=1#top', width: 1440, id: 'abc123' })).toBe(
      'https://example.com/a?b=1#ant=1440=abc123',
    );
  });

  it('falls back to a width the extension accepts before the room has reported one', () => {
    expect(liveRoomUrl({ url: 'https://example.com/', width: 0, id: 'abc123' })).toBe(
      'https://example.com/#ant=1280=abc123',
    );
  });
});

describe('linkTarget', () => {
  const id = 'a'.repeat(21);

  it("a link between a zip's pages becomes the path the viewer frames", () => {
    expect(linkTarget({ url: `${origin}/h/${id}/docs/about.html#team`, origin })).toBe(`/h/${id}/docs/about.html`);
    expect(linkTarget({ url: `${origin}/h/${id}/index.html`, origin })).toBe(`/h/${id}`);
  });

  it('anything else is left for the proxy to judge', () => {
    for (const url of ['https://example.org/h/x', `${origin}/pricing`, `https://evil.example/h/${id}/a.html`]) {
      expect(linkTarget({ url, origin })).toBe(url);
    }
  });
});
