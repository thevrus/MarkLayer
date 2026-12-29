import type { Database } from 'bun:sqlite';
import { beforeEach, describe, expect, mock, test } from 'bun:test';
import { toolsFor } from '@marklayer/agent-tools';
import { z } from 'zod/mini';
import { hashToken } from './auth/tokens';
import { nowInSeconds } from './store';
import { insertRow, migratedSqlite, SqliteD1, unsupported } from './test-d1';
import { FakeExecutionContext, FakeRoomNamespace, fakeEnv } from './test-env';

mock.module('cloudflare:workers', () => ({ DurableObject: class {}, WorkerEntrypoint: class {} }));
const { oauthRoutes } = await import('./oauth');
const { auth } = await import('./auth');

const ORIGIN = 'https://marklayer.app';
const REDIRECT = 'https://agent.example/callback';

/** The calls the OAuth library makes, over a map. */
class MemoryKv implements KVNamespace {
  readonly entries = new Map<string, string>();
  get: KVNamespace['get'] = async (key: unknown, options?: unknown) => {
    const value = this.entries.get(String(key)) ?? null;
    const type = typeof options === 'object' && options !== null && 'type' in options ? options.type : options;
    return value !== null && type === 'json' ? JSON.parse(value) : value;
  };
  put: KVNamespace['put'] = async (key, value) => void this.entries.set(key, String(value));
  delete: KVNamespace['delete'] = async (key) => void this.entries.delete(key);
  list: KVNamespace['list'] = async <M>(options?: KVNamespaceListOptions | null) => {
    const keys: KVNamespaceListKey<M>[] = [...this.entries.keys()]
      .filter((name) => name.startsWith(options?.prefix ?? ''))
      .map((name) => ({ name }));
    return { list_complete: true, keys, cacheStatus: null };
  };
  getWithMetadata = unsupported;
}

let sqlite: Database;
let kv: MemoryKv;
const env = (over: object = {}) => ({
  ...fakeEnv(),
  DB: new SqliteD1(sqlite),
  ANNOTATION_ROOM: new FakeRoomNamespace(),
  APP_ORIGIN: ORIGIN,
  OAUTH_KV: kv,
  ...over,
});

async function signIn({ userId, token }: { userId: string; token: string }) {
  insertRow({
    sqlite,
    table: 'users',
    row: { id: userId, email: `${userId}@example.com`, last_seen_at: nowInSeconds() },
  });
  const id = await hashToken(token);
  insertRow({ sqlite, table: 'sessions', row: { id, user_id: userId, expires_at: nowInSeconds() + 1000 } });
}

beforeEach(async () => {
  sqlite = migratedSqlite();
  kv = new MemoryKv();
  await signIn({ userId: 'ana', token: 'tok' });
});

const send = (path: string, init: RequestInit = {}, over: object = {}) =>
  oauthRoutes.fetch(
    new Request(`${ORIGIN}${path}`, { redirect: 'manual', ...init }),
    env(over),
    new FakeExecutionContext(),
  );

const NAVIGATION = { 'Sec-Fetch-Dest': 'document', 'Sec-Fetch-Mode': 'navigate' };
const SESSION = { Cookie: 'ml_session=tok' };

const VERIFIER = 'v'.repeat(43);
async function challenge() {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(VERIFIER));
  return Buffer.from(digest).toString('base64url');
}

async function register(name = 'Claude Code') {
  const res = await send('/auth/oauth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ client_name: name, redirect_uris: [REDIRECT], token_endpoint_auth_method: 'none' }),
  });
  expect(res.status).toBe(201);
  return z.object({ client_id: z.string() }).parse(await res.json()).client_id;
}

async function authorizeUrl({ clientId, redirect = REDIRECT }: { clientId: string; redirect?: string }) {
  const query = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: redirect,
    state: 'st',
    scope: 'boards',
    resource: `${ORIGIN}/api/mcp`,
    code_challenge: await challenge(),
    code_challenge_method: 'S256',
  });
  return `/auth/authorize?${query}`;
}

const cookiePair = (res: Response) => res.headers.get('Set-Cookie')?.split(';')[0] ?? '';

/** Opens the consent page and presses one of its buttons. */
async function decide({
  clientId,
  decision,
  headers = {},
}: {
  clientId: string;
  decision: string;
  headers?: Record<string, string>;
}) {
  const url = await authorizeUrl({ clientId });
  const shown = await send(url, { headers: { ...NAVIGATION, ...SESSION } });
  const handle = /name="handle" value="([^"]+)"/.exec(await shown.text())?.[1] ?? '';
  expect(handle).not.toBe('');
  return send(url, {
    method: 'POST',
    headers: {
      ...NAVIGATION,
      'Content-Type': 'application/x-www-form-urlencoded',
      Origin: ORIGIN,
      Cookie: `${SESSION.Cookie}; ${cookiePair(shown)}`,
      ...headers,
    },
    body: new URLSearchParams({ handle, decision }).toString(),
  });
}

async function connect(): Promise<string> {
  const clientId = await register();
  const allowed = await decide({ clientId, decision: 'allow' });
  expect(allowed.status).toBe(302);
  const code = new URL(allowed.headers.get('Location') ?? '').searchParams.get('code') ?? '';
  const res = await send('/auth/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      client_id: clientId,
      redirect_uri: REDIRECT,
      code_verifier: VERIFIER,
      resource: `${ORIGIN}/api/mcp`,
    }).toString(),
  });
  expect(res.status).toBe(200);
  return z.object({ access_token: z.string() }).parse(await res.json()).access_token;
}

const rpc = ({ token, method, params = {} }: { token?: string; method: string; params?: object }) =>
  send('/api/mcp', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
const payload = async (res: Response): Promise<unknown> => {
  const frame = (await res.text()).split('\n').find((line) => line.startsWith('data: {'));
  return JSON.parse(frame?.slice('data: '.length) ?? 'null');
};
const toolResult = z.object({
  result: z.object({ content: z.array(z.object({ text: z.string() })), isError: z.optional(z.boolean()) }),
});
async function tool({ token, name, args = {} }: { token: string; name: string; args?: object }) {
  const { result } = toolResult.parse(
    await payload(await rpc({ token, method: 'tools/call', params: { name, arguments: args } })),
  );
  return { text: result.content[0]?.text ?? '', isError: result.isError ?? false };
}

describe('discovery', () => {
  test('an agent with no token is pointed from the endpoint to the authorization server', async () => {
    const refused = await rpc({ method: 'tools/list' });
    expect(refused.status).toBe(401);
    const metadata = `${ORIGIN}/.well-known/oauth-protected-resource/api/mcp`;
    expect(refused.headers.get('WWW-Authenticate')).toContain(`resource_metadata="${metadata}"`);
    const resource = await (await send(new URL(metadata).pathname)).json();
    expect(resource).toMatchObject({ resource: `${ORIGIN}/api/mcp`, authorization_servers: [`${ORIGIN}/auth`] });
    const server = await (await send('/.well-known/oauth-authorization-server/auth')).json();
    expect(server).toMatchObject({ issuer: `${ORIGIN}/auth`, authorization_endpoint: `${ORIGIN}/auth/authorize` });
  });

  test('nothing answers at the root, where a password-protected room would send its agent looking', async () => {
    for (const path of ['oauth-authorization-server', 'oauth-protected-resource', 'oauth-protected-resource/s/abc/mcp'])
      expect((await send(`/.well-known/${path}`)).status).toBe(404);
  });

  test('without a namespace bound, or on another host, the whole feature is off', async () => {
    for (const over of [{ OAUTH_KV: undefined }, { APP_ORIGIN: 'https://elsewhere.example' }]) {
      for (const path of ['/api/mcp', '/auth/oauth/register', '/.well-known/oauth-authorization-server/auth'])
        expect((await send(path, {}, over)).status).toBe(404);
      expect(await (await send('/auth/agents', { headers: SESSION }, over)).json<object>()).toEqual({
        url: null,
        agents: [],
      });
    }
  });
});

describe('the consent page', () => {
  // A proxied page is same-origin with this one: every other way to reach it is a script's way.
  test.each(['empty', 'iframe', 'embed', 'object', undefined])('is not given to a request for %s', async (dest) => {
    const url = await authorizeUrl({ clientId: await register() });
    const headers = { ...SESSION, ...(dest ? { 'Sec-Fetch-Dest': dest } : {}) };
    for (const method of ['GET', 'POST']) {
      const res = await send(url, { method, headers });
      expect(res.status).toBe(400);
      expect(await res.text()).not.toContain('name="handle"');
      expect(res.headers.get('Set-Cookie')).toBeNull();
    }
  });

  test('cannot be framed, or driven by the page that opened it', async () => {
    const res = await send(await authorizeUrl({ clientId: await register() }), {
      headers: { ...NAVIGATION, ...SESSION },
    });
    expect(res.headers.get('Cross-Origin-Opener-Policy')).toBe('same-origin');
    expect(res.headers.get('X-Frame-Options')).toBe('DENY');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });

  test("names where access goes, and never renders a client's name as markup", async () => {
    const clientId = await register('<img src=x onerror=alert(1)>');
    const text = await (
      await send(await authorizeUrl({ clientId }), { headers: { ...NAVIGATION, ...SESSION } })
    ).text();
    expect(text).toContain('agent.example');
    expect(text).toContain('&lt;img src=x');
    expect(text).not.toContain('<img src=x');
  });

  test('an address the client did not register is refused here, never redirected to', async () => {
    const url = await authorizeUrl({ clientId: await register(), redirect: 'https://evil.example/' });
    const res = await send(url, { headers: { ...NAVIGATION, ...SESSION } });
    expect(res.status).toBe(400);
    expect(res.headers.get('Location')).toBeNull();
  });

  test('a cross-site post, or a handle from another browser, grants nothing', async () => {
    const clientId = await register();
    const crossSite = await decide({
      clientId,
      decision: 'allow',
      headers: { Origin: 'https://evil.example', 'Sec-Fetch-Site': 'cross-site' },
    });
    expect(crossSite.status).toBe(403);
    const otherBrowser = await decide({ clientId, decision: 'allow', headers: SESSION });
    expect(otherBrowser.status).toBe(400);
    expect([...kv.entries.keys()].filter((key) => key.startsWith('grant:'))).toEqual([]);
  });

  test('Cancel tells the agent no', async () => {
    const res = await decide({ clientId: await register(), decision: 'deny' });
    const to = new URL(res.headers.get('Location') ?? '');
    expect(to.origin).toBe('https://agent.example');
    expect(to.searchParams.get('error')).toBe('access_denied');
  });

  test('signed out, it asks for an email and the magic link comes back to it', async () => {
    const url = await authorizeUrl({ clientId: await register() });
    const page = await send(url, { headers: NAVIGATION });
    expect(await page.text()).toContain('type="email"');
    const token = 'A'.repeat(43);
    insertRow({
      sqlite,
      table: 'login_tokens',
      row: { id: await hashToken(token), email: 'ana@example.com', expires_at: nowInSeconds() + 60 },
    });
    const verify = (cookie: string) =>
      auth.request(
        `${ORIGIN}/verify`,
        {
          method: 'POST',
          headers: { Origin: ORIGIN, 'Content-Type': 'application/x-www-form-urlencoded', Cookie: cookie },
          body: `token=${token}`,
        },
        env(),
        new FakeExecutionContext(),
      );
    expect((await verify(cookiePair(page))).headers.get('Location')).toBe(url);
    sqlite.exec('UPDATE login_tokens SET used_at = NULL');
    expect((await verify('ml_next=https%3A%2F%2Fevil.example')).headers.get('Location')).toBe('/app');
  });
});

describe('the account endpoint', () => {
  const board = ({ id, owner }: { id: string; owner: string | null }) =>
    insertRow({ sqlite, table: 'annotations', row: { id, ops: '[]', url: 'https://example.com/', owner_id: owner } });

  test('serves every per-board tool with a room argument, plus the two that find and make one', async () => {
    const token = await connect();
    const tools = z.object({
      result: z.object({
        tools: z.array(
          z.object({ name: z.string(), inputSchema: z.object({ required: z.optional(z.array(z.string())) }) }),
        ),
      }),
    });
    const listed = tools.parse(await payload(await rpc({ token, method: 'tools/list' }))).result.tools;
    expect(listed.map((t) => t.name).sort()).toEqual(
      ['marklayer_list_boards', 'marklayer_create_board', ...toolsFor('http').map((t) => t.name)].sort(),
    );
    const roomless = listed.filter((t) => !t.inputSchema.required?.includes('room')).map((t) => t.name);
    expect(roomless.sort()).toEqual(['marklayer_create_board', 'marklayer_list_boards', 'marklayer_share_preview']);
  });

  test('lists only this account, and saves what it creates to it', async () => {
    board({ id: 'mine', owner: 'ana' });
    board({ id: 'theirs', owner: 'bo' });
    const token = await connect();
    expect((await tool({ token, name: 'marklayer_list_boards' })).text).not.toContain('theirs');
    const made = await tool({ token, name: 'marklayer_create_board', args: { url: 'https://example.com/pricing' } });
    expect(made.isError).toBe(false);
    const { text } = await tool({ token, name: 'marklayer_list_boards' });
    expect(text).toContain('/s/mine');
    expect(text).toContain('https://example.com/pricing');
  });

  test.each(['http://127.0.0.1/', 'file:///etc/passwd', `${ORIGIN}/app`, 'nope'])(
    'opens no board on %s',
    async (url) => {
      const token = await connect();
      expect((await tool({ token, name: 'marklayer_create_board', args: { url } })).isError).toBe(true);
    },
  );

  test("the owner's protected board opens; someone else's does not, and is not counted as a password guess", async () => {
    for (const [id, owner] of [
      ['mine', 'ana'],
      ['theirs', 'bo'],
    ]) {
      insertRow({ sqlite, table: 'annotations', row: { id, ops: '[]', owner_id: owner, password_hash: 'x' } });
    }
    const token = await connect();
    const read = (id: string) =>
      tool({ token, name: 'marklayer_list_annotations', args: { room: `${ORIGIN}/s/${id}` } });
    expect((await read('mine')).isError).toBe(false);
    const refused = await read('theirs');
    expect(refused.isError).toBe(true);
    expect(refused.text).toContain('password protected');
    expect(sqlite.query('SELECT * FROM unlock_failures').all()).toEqual([]);
  });

  test('a mistyped link is an error, not a new board', async () => {
    const token = await connect();
    const res = await tool({ token, name: 'marklayer_list_annotations', args: { room: 'V1StGXR8_Z5jdHi6B-myT' } });
    expect(res).toEqual({ text: expect.stringContaining('no board'), isError: true });
  });

  test('disconnecting from the dashboard ends access; another account cannot do it', async () => {
    const token = await connect();
    await signIn({ userId: 'bo', token: 'tok2' });
    const agents = z.object({ url: z.string(), agents: z.array(z.object({ id: z.string(), name: z.string() })) });
    const listed = agents.parse(await (await send('/auth/agents', { headers: SESSION })).json());
    expect(listed.agents.map((a) => a.name)).toEqual(['Claude Code']);
    const path = `/auth/agents/${listed.agents[0]?.id}`;
    expect((await send(path, { method: 'DELETE' })).status).toBe(401);
    await send(path, { method: 'DELETE', headers: { Cookie: 'ml_session=tok2' } });
    expect((await rpc({ token, method: 'tools/list' })).status).toBe(200);
    await send(path, { method: 'DELETE', headers: SESSION });
    expect((await rpc({ token, method: 'tools/list' })).status).toBe(401);
  });
});
