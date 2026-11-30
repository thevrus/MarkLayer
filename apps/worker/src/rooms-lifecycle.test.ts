import { describe, expect, test } from 'bun:test';
import { sweepExpired, sweepPageCards } from './rooms-lifecycle';
import { insertRow, migratedSqlite, SqliteD1, unsupported } from './test-d1';
import { FakeBucket, FakeRoomNamespace } from './test-env';

class FakeObject implements R2Object {
  readonly version = '';
  readonly size = 0;
  readonly etag = '';
  readonly httpEtag = '';
  readonly checksums = { toJSON: unsupported };
  readonly storageClass = 'Standard';
  writeHttpMetadata = unsupported;
  constructor(
    readonly key: string,
    readonly uploaded: Date,
  ) {}
}

const object = (key: string, uploaded: Date) => new FakeObject(key, uploaded);

type Page = { objects: R2Object[]; cursor?: string };

/** R2's listing is a truncated/untruncated union; the last page is the one without a cursor. */
function listing(page: Page | undefined): R2Objects {
  if (!page) return { objects: [], delimitedPrefixes: [], truncated: false };
  const { objects, cursor } = page;
  return cursor === undefined
    ? { objects, delimitedPrefixes: [], truncated: false }
    : { objects, delimitedPrefixes: [], truncated: true, cursor };
}

describe('sweepPageCards', () => {
  test('deletes only cards older than the cutoff, across every listing page', async () => {
    const cutoff = new Date('2026-06-01T00:00:00Z');
    const old = new Date('2026-01-01T00:00:00Z');
    const fresh = new Date('2026-10-01T00:00:00Z');
    const pages: Page[] = [
      { objects: [object('a', old), object('b', fresh)], cursor: 'c1' },
      { objects: [object('c', old)] },
    ];
    const cursors: (string | undefined)[] = [];
    const deleted: string[][] = [];
    const bucket = new FakeBucket({
      list: async (opts) => {
        cursors.push(opts?.cursor);
        return listing(pages[cursors.length - 1]);
      },
      delete: async (keys) => void deleted.push([keys].flat()),
    });

    await sweepPageCards({ bucket, olderThan: cutoff });

    expect(cursors).toEqual([undefined, 'c1']);
    expect(deleted.flat().sort()).toEqual(['a', 'c']);
  });
});

describe('sweepExpired', () => {
  test("empties the folder of a zip whose row expires, with one listing, and leaves a live one's files", async () => {
    const [live, gone, plain] = ['l'.repeat(21), 'g'.repeat(21), 'p'.repeat(21)];
    const sqlite = migratedSqlite();
    insertRow({ sqlite, table: 'uploads', row: { id: live, size: 1 } });
    insertRow({ sqlite, table: 'uploads', row: { id: gone, size: 1, last_accessed_at: 0 } });
    insertRow({ sqlite, table: 'uploads', row: { id: plain, size: 1, last_accessed_at: 0 } });
    const now = new Date();
    const deleted: string[][] = [];
    const listed: (string | undefined)[] = [];
    const bucket = new FakeBucket({
      list: async (opts) => {
        listed.push(opts?.prefix);
        return opts?.delimiter
          ? { objects: [], delimitedPrefixes: [`site/${live}/`, `site/${gone}/`], truncated: false }
          : listing({ objects: [object(`${opts?.prefix}index.html`, now), object(`${opts?.prefix}css/a.css`, now)] });
      },
      delete: async (keys) => void deleted.push([keys].flat()),
    });

    await sweepExpired({
      env: { DB: new SqliteD1(sqlite), ANNOTATION_ROOM: new FakeRoomNamespace(), FILE_BUCKET: bucket },
    });

    expect(deleted.flat().filter((key) => key.startsWith('site/'))).toEqual([
      `site/${gone}/index.html`,
      `site/${gone}/css/a.css`,
    ]);
    expect(listed).toEqual(['site/', `site/${gone}/`]);
  });

  test('a failing upload sweep still sweeps the page cards', async () => {
    const sqlite = migratedSqlite();
    insertRow({ sqlite, table: 'uploads', row: { id: 'g'.repeat(21), size: 1, last_accessed_at: 0 } });
    const cards: string[] = [];
    const og = new FakeBucket({
      list: async (opts) => {
        cards.push(opts?.prefix ?? '');
        return listing(undefined);
      },
    });
    const files = new FakeBucket({
      delete: async () => {
        throw new Error('R2 is down');
      },
      list: async () => listing(undefined),
    });
    const env = {
      DB: new SqliteD1(sqlite),
      ANNOTATION_ROOM: new FakeRoomNamespace(),
      FILE_BUCKET: files,
      OG_BUCKET: og,
    };
    await expect(sweepExpired({ env })).rejects.toThrow('R2 is down');
    expect(cards).toEqual(['page/']);
  });
});
