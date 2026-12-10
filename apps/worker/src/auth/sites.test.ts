import { describe, expect, test } from 'bun:test';
import { insertRow, migratedSqlite, SqliteD1 } from '../test-d1';
import { roomsActedOn, withSites } from './sites';

const link = (id: string) => ({
  id,
  url: `https://site.example/${id}`,
  createdAt: 0,
  lastAccessedAt: 0,
  expiresAt: null,
  access: 'edit' as const,
  ownerExpiresAt: null,
  folderId: null,
  passwordProtected: false,
});

const comment = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  tool: 'comment',
  num: 1,
  text: 'fix',
  x: 0,
  y: 0,
  ts: 1,
  color: '#c8372d',
  lineWidth: 2,
  ...extra,
});

describe('withSites', () => {
  test('folds a project into one row on its first page, with pages and open threads counted', async () => {
    const sqlite = migratedSqlite();
    insertRow({
      sqlite,
      table: 'annotations',
      row: {
        id: 'home',
        ops: JSON.stringify([comment('a'), comment('b', { status: 'resolved' })]),
        owner_id: 'u1',
        project_id: 'proj',
      },
    });
    insertRow({
      sqlite,
      table: 'annotations',
      row: {
        id: 'about',
        ops: JSON.stringify([comment('c'), comment('d', { parentId: 'c' })]),
        owner_id: 'u1',
        project_id: 'proj',
      },
    });
    // Someone else's page in the same project is neither a page of this row nor counted.
    insertRow({
      sqlite,
      table: 'annotations',
      row: { id: 'theirs', ops: JSON.stringify([comment('e')]), owner_id: 'u2', project_id: 'proj' },
    });
    insertRow({ sqlite, table: 'projects', row: { id: 'proj', page_ids: '["home","theirs","about"]' } });
    const rows = await withSites({
      db: new SqliteD1(sqlite),
      ownerId: 'u1',
      links: [link('home'), link('about'), link('solo')],
    });
    expect(rows.map((r) => r.id)).toEqual(['home', 'solo']);
    expect(rows[0]?.site).toEqual({ projectId: 'proj', pageCount: 2, openCount: 2 });
    expect(rows[1]?.site).toBeUndefined();
  });

  test("keeps a later page listed when the first page is not this person's", async () => {
    const sqlite = migratedSqlite();
    insertRow({ sqlite, table: 'annotations', row: { id: 'mine', ops: '[]', owner_id: 'u1', project_id: 'proj' } });
    insertRow({ sqlite, table: 'projects', row: { id: 'proj', page_ids: '["theirs","mine"]' } });
    const rows = await withSites({ db: new SqliteD1(sqlite), ownerId: 'u1', links: [link('mine')] });
    expect(rows.map((r) => r.id)).toEqual(['mine']);
    expect(rows[0]?.site).toBeUndefined();
  });

  test("a stranger's bundle of two pages already in other projects folds nothing", async () => {
    const sqlite = migratedSqlite();
    insertRow({ sqlite, table: 'annotations', row: { id: 'a', ops: '[]', owner_id: 'u1', project_id: 'pa' } });
    insertRow({ sqlite, table: 'annotations', row: { id: 'b', ops: '[]', owner_id: 'u1', project_id: 'pb' } });
    insertRow({ sqlite, table: 'projects', row: { id: 'pa', page_ids: '["a"]' } });
    insertRow({ sqlite, table: 'projects', row: { id: 'pb', page_ids: '["b"]' } });
    insertRow({ sqlite, table: 'projects', row: { id: 'evil', page_ids: '["a","b"]' } });
    const db = new SqliteD1(sqlite);
    const rows = await withSites({ db, ownerId: 'u1', links: [link('a'), link('b')] });
    expect(rows.map((r) => [r.id, r.site])).toEqual([
      ['a', undefined],
      ['b', undefined],
    ]);
    expect(await roomsActedOn({ db, id: 'a', ownerId: 'u1' })).toEqual(['a']);
  });
});

describe('roomsActedOn', () => {
  test('a project row reaches every page of it the owner holds', async () => {
    const sqlite = migratedSqlite();
    insertRow({ sqlite, table: 'annotations', row: { id: 'home', ops: '[]', owner_id: 'u1', project_id: 'proj' } });
    insertRow({ sqlite, table: 'annotations', row: { id: 'about', ops: '[]', owner_id: 'u1', project_id: 'proj' } });
    insertRow({ sqlite, table: 'annotations', row: { id: 'stray', ops: '[]', owner_id: 'u2', project_id: 'proj' } });
    insertRow({ sqlite, table: 'projects', row: { id: 'proj', page_ids: '["home","about","stray"]' } });
    expect(await roomsActedOn({ db: new SqliteD1(sqlite), id: 'home', ownerId: 'u1' })).toEqual(['home', 'about']);
  });

  test('a lone link, or a later page, is only itself', async () => {
    const sqlite = migratedSqlite();
    expect(await roomsActedOn({ db: new SqliteD1(sqlite), id: 'solo', ownerId: 'u1' })).toEqual(['solo']);
    insertRow({ sqlite, table: 'annotations', row: { id: 'home', ops: '[]', owner_id: 'u1', project_id: 'proj' } });
    insertRow({ sqlite, table: 'annotations', row: { id: 'about', ops: '[]', owner_id: 'u1', project_id: 'proj' } });
    insertRow({ sqlite, table: 'projects', row: { id: 'proj', page_ids: '["home","about"]' } });
    expect(await roomsActedOn({ db: new SqliteD1(sqlite), id: 'about', ownerId: 'u1' })).toEqual(['about']);
  });
});
