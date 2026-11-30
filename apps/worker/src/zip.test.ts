import { describe, expect, test } from 'bun:test';
import { buildZip } from './test-zip';
import { readZipDirectory, readZipEntry } from './zip';

const entriesOf = (bytes: Uint8Array) => {
  const directory = readZipDirectory({ bytes, maxEntries: 100 });
  if ('status' in directory) throw new Error(directory.message);
  return directory.entries;
};
const text = (bytes: Uint8Array | null) => (bytes ? new TextDecoder().decode(bytes) : null);

describe('readZipEntry', () => {
  test('unpacks deflated and stored entries to their own bytes', async () => {
    const bytes = await buildZip([
      { name: 'a.css', data: 'body{color:red}'.repeat(500) },
      { name: 'b.txt', data: 'stored as is', store: true },
    ]);
    const [a, b] = entriesOf(bytes);
    if (!a || !b) throw new Error('entries missing');
    expect(text(await readZipEntry({ bytes, entry: a }))).toBe('body{color:red}'.repeat(500));
    expect(text(await readZipEntry({ bytes, entry: b }))).toBe('stored as is');
  });

  test('a bomb that declares a small size is dropped at that size, not unpacked', async () => {
    // 64MB of zeros deflates to ~64KB; the directory claims 1KB.
    const bytes = await buildZip([{ name: 'bomb.png', data: new Uint8Array(64 * 1024 * 1024), declaredSize: 1024 }]);
    expect(bytes.byteLength).toBeLessThan(200 * 1024);
    const [bomb] = entriesOf(bytes);
    if (!bomb) throw new Error('entry missing');
    expect(await readZipEntry({ bytes, entry: bomb })).toBeNull();
  });

  test('an entry shorter than it declares, or cut short, is refused too', async () => {
    const short = await buildZip([{ name: 'a.txt', data: 'abc', declaredSize: 4000 }]);
    const [a] = entriesOf(short);
    if (!a) throw new Error('entry missing');
    expect(await readZipEntry({ bytes: short, entry: a })).toBeNull();

    const whole = await buildZip([{ name: 'a.txt', data: 'x'.repeat(5000) }]);
    const [b] = entriesOf(whole);
    if (!b) throw new Error('entry missing');
    expect(await readZipEntry({ bytes: whole, entry: { ...b, compressedSize: b.compressedSize - 4 } })).toBeNull();
    expect(await readZipEntry({ bytes: whole, entry: { ...b, offset: whole.byteLength - 8 } })).toBeNull();
  });
});

describe('readZipDirectory', () => {
  test('refuses what is not a zip, an encrypted entry and a directory past the cap', async () => {
    expect(readZipDirectory({ bytes: new TextEncoder().encode('<html>'), maxEntries: 10 })).toMatchObject({
      status: 415,
    });
    const locked = await buildZip([{ name: 'a.html', data: '<p>', flags: 0x801 }]);
    expect(readZipDirectory({ bytes: locked, maxEntries: 10 })).toMatchObject({ status: 415 });
    const many = await buildZip(Array.from({ length: 11 }, (_, i) => ({ name: `${i}.txt`, data: 'x' })));
    expect(readZipDirectory({ bytes: many, maxEntries: 10 })).toMatchObject({ status: 413 });
  });

  test('a directory that points outside the file is not followed', async () => {
    const bytes = await buildZip([{ name: 'a.html', data: '<p>' }]);
    const view = new DataView(bytes.buffer);
    view.setUint32(bytes.byteLength - 22 + 12, 0x00ffffff, true);
    expect(readZipDirectory({ bytes, maxEntries: 10 })).toMatchObject({ status: 415 });
  });
});
