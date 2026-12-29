import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import type { OwnedLink } from '../../shared/accounts';
import { deleteLink, links, updateLinkSettings } from './session';

const realFetch = globalThis.fetch;

const held: OwnedLink = {
  id: 'a',
  url: 'https://example.com',
  createdAt: 1,
  lastAccessedAt: 2,
  expiresAt: null,
  access: 'edit',
  ownerExpiresAt: null,
  folderId: null,
  passwordProtected: false,
};

function stubServer({ patch, remove }: { patch?: Response; remove?: Response }) {
  globalThis.fetch = Object.assign(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      const path = String(input);
      if (method === 'PATCH' && path === '/auth/links/a' && patch) return patch;
      if (method === 'DELETE' && path === '/auth/links/a/room' && remove) return remove;
      if (method === 'GET' && path === '/auth/links') return Response.json({ links: [held] });
      return new Response('unexpected', { status: 404 });
    },
    { preconnect: realFetch.preconnect },
  );
}

describe('updateLinkSettings', () => {
  beforeEach(() => {
    links.value = [held];
  });
  afterEach(() => {
    globalThis.fetch = realFetch;
    links.value = [];
  });

  it('a refused settings change leaves the dashboard showing what the server holds', async () => {
    stubServer({ patch: Response.json({ error: 'x' }, { status: 500 }) });
    expect(await updateLinkSettings({ id: 'a', patch: { access: 'view' } })).toBe(false);
    expect(links.value[0]?.access).toBe('edit');
  });

  it('a 200 that did not update anything is still a refusal', async () => {
    stubServer({ patch: Response.json({ updated: false }) });
    expect(await updateLinkSettings({ id: 'a', patch: { access: 'view' } })).toBe(false);
    expect(links.value[0]?.access).toBe('edit');
  });

  it('an accepted settings change sticks', async () => {
    stubServer({ patch: Response.json({ updated: true }) });
    expect(await updateLinkSettings({ id: 'a', patch: { access: 'view' } })).toBe(true);
    expect(links.value[0]?.access).toBe('view');
  });
});

describe('deleteLink', () => {
  beforeEach(() => {
    links.value = [held];
  });
  afterEach(() => {
    globalThis.fetch = realFetch;
    links.value = [];
  });

  it.each([
    ['refused', Response.json({ error: 'x' }, { status: 500 })],
    ['not yours', Response.json({ deleted: 0 })],
  ])('a delete that was %s leaves the row, since the board is still up', async (_, remove) => {
    stubServer({ remove });
    expect(await deleteLink('a')).toBe(false);
    expect(links.value).toEqual([held]);
  });

  it('a delete that took drops the row', async () => {
    stubServer({ remove: Response.json({ deleted: 1 }) });
    expect(await deleteLink('a')).toBe(true);
    expect(links.value).toEqual([]);
  });
});
