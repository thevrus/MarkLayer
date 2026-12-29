import { afterEach, beforeEach, describe, expect, mock, test } from 'bun:test';

// Importing the rename path reaches `ops`, which keeps drafts in IndexedDB; the test DOM has none.
mock.module('idb-keyval', () => ({
  createStore: () => ({}),
  get: async () => undefined,
  set: async () => {},
  del: async () => {},
}));

const { isRandomUserName, randomUserName, userName } = await import('@ext/lib/identity');
const { NAME_SAVE_SETTLE_MS, syncAccountName } = await import('./accountName');

const realFetch = globalThis.fetch;
const setFetch = (value: unknown) =>
  Object.defineProperty(globalThis, 'fetch', { value, configurable: true, writable: true });
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

let saves: string[] = [];
let stop = () => {};

/** Signs in as `user`, or nobody, and lets the first answer land. */
async function start(user: { id: string; email: string; name?: string | null } | null) {
  setFetch(async (_url: string, init?: RequestInit) => {
    if (init?.method === 'PATCH') {
      saves.push(String(init.body));
      return Response.json({ updated: true });
    }
    return Response.json({ user });
  });
  stop = syncAccountName();
  await wait(5);
}

describe('syncAccountName', () => {
  beforeEach(() => {
    saves = [];
    userName.value = 'Jazzy Quokka';
  });
  afterEach(() => {
    stop();
    setFetch(realFetch);
  });

  test("the account's name replaces this browser's, and is not saved straight back", async () => {
    await start({ id: 'u1', email: 'a@b.com', name: 'Ana' });
    expect(userName.value).toBe('Ana');
    await wait(NAME_SAVE_SETTLE_MS + 50);
    expect(saves).toEqual([]);
  });

  test('a placeholder is never saved over an empty account; a typed name is, once', async () => {
    await start({ id: 'u1', email: 'a@b.com', name: null });
    await wait(NAME_SAVE_SETTLE_MS + 50);
    expect(saves).toEqual([]);
    for (const typed of ['A', 'An', 'Ana']) userName.value = typed;
    await wait(NAME_SAVE_SETTLE_MS + 50);
    expect(saves).toEqual(['{"name":"Ana"}']);
  });

  test('signed out, a rename goes nowhere', async () => {
    await start(null);
    userName.value = 'Ana';
    await wait(NAME_SAVE_SETTLE_MS + 50);
    expect(saves).toEqual([]);
  });
});

test('isRandomUserName knows every rolled name, and not a chosen one', () => {
  for (let i = 0; i < 50; i++) expect(isRandomUserName(randomUserName())).toBe(true);
  for (const chosen of ['Ana', 'Jazzy', 'Jazzy Quokka Smith', 'Otter Jazzy'])
    expect(isRandomUserName(chosen)).toBe(false);
});
