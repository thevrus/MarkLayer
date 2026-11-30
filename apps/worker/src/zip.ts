/**
 * Reading a zip a stranger sent, inside a Worker. The central directory is parsed by hand and
 * each entry inflated by the platform's `DecompressionStream`, so nothing here trusts a size the
 * archive declares: `readZipEntry` writes into a buffer of the declared size and gives up on the
 * first byte past it. Layout per PKWARE's APPNOTE 6.3.10, sections 4.3.7, 4.3.12 and 4.3.16.
 */

import type { Refusal } from './uploads';

const END_OF_DIRECTORY = 0x06054b50;
const DIRECTORY_ENTRY = 0x02014b50;
const LOCAL_HEADER = 0x04034b50;
const END_OF_DIRECTORY_BYTES = 22;
const DIRECTORY_ENTRY_BYTES = 46;
const LOCAL_HEADER_BYTES = 30;
/** The end record is followed only by a comment, whose length is a 16-bit field. */
const MAX_COMMENT_BYTES = 0xffff;
/** A field at its ceiling means the real value lives in a zip64 record, which this does not read. */
const ZIP64_16 = 0xffff;
const ZIP64_32 = 0xffffffff;

export const ZIP_STORED = 0;
export const ZIP_DEFLATED = 8;

const UNIX = 3;
const FILE_TYPE_MASK = 0o170000;
const SYMLINK = 0o120000;
/** Compressed input handed to the inflater at a time: deflate tops out near 1032:1, so ~8MB per chunk before the size check. */
const INFLATE_CHUNK_BYTES = 8 * 1024;

export interface ZipEntry {
  name: string;
  method: number;
  compressedSize: number;
  /** Declared, not measured: `readZipEntry` holds the entry to it. */
  size: number;
  /** Where its local header starts. */
  offset: number;
  symlink: boolean;
}

const NOT_A_ZIP: Refusal = { status: 415, message: 'Not a readable zip file' };

/** The archive's entries as its central directory lists them, or why it will not be read. */
export function readZipDirectory({
  bytes,
  maxEntries,
}: {
  bytes: Uint8Array;
  maxEntries: number;
}): { entries: ZipEntry[] } | Refusal {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const end = findEndOfDirectory(view);
  if (end === null) return NOT_A_ZIP;

  const count = view.getUint16(end + 10, true);
  const directoryBytes = view.getUint32(end + 12, true);
  const directoryStart = view.getUint32(end + 16, true);
  const spansDisks = view.getUint16(end + 4, true) !== 0 || view.getUint16(end + 6, true) !== 0;
  if (spansDisks || view.getUint16(end + 8, true) !== count) return NOT_A_ZIP;
  if (count === ZIP64_16 || directoryBytes === ZIP64_32 || directoryStart === ZIP64_32) {
    return { status: 413, message: 'Zip too large' };
  }
  if (count > maxEntries) return { status: 413, message: 'Too many files in zip' };
  if (directoryStart + directoryBytes > end) return NOT_A_ZIP;

  const decoder = new TextDecoder();
  const entries: ZipEntry[] = [];
  let at = directoryStart;
  for (let i = 0; i < count; i++) {
    if (at + DIRECTORY_ENTRY_BYTES > end || view.getUint32(at, true) !== DIRECTORY_ENTRY) return NOT_A_ZIP;
    const flags = view.getUint16(at + 8, true);
    if (flags & 1) return { status: 415, message: 'Password-protected zips cannot be opened' };
    const compressedSize = view.getUint32(at + 20, true);
    const size = view.getUint32(at + 24, true);
    const nameBytes = view.getUint16(at + 28, true);
    const offset = view.getUint32(at + 42, true);
    if (compressedSize === ZIP64_32 || size === ZIP64_32 || offset === ZIP64_32) {
      return { status: 413, message: 'Zip too large' };
    }
    const next = at + DIRECTORY_ENTRY_BYTES + nameBytes + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    if (next > end) return NOT_A_ZIP;
    const madeOn = view.getUint16(at + 4, true) >> 8;
    const mode = view.getUint32(at + 38, true) >>> 16;
    entries.push({
      name: decoder.decode(bytes.subarray(at + DIRECTORY_ENTRY_BYTES, at + DIRECTORY_ENTRY_BYTES + nameBytes)),
      method: view.getUint16(at + 10, true),
      compressedSize,
      size,
      offset,
      symlink: madeOn === UNIX && (mode & FILE_TYPE_MASK) === SYMLINK,
    });
    at = next;
  }
  return { entries };
}

/** Scanned backwards: the record sits at the very end, behind at most a comment. */
function findEndOfDirectory(view: DataView): number | null {
  const last = view.byteLength - END_OF_DIRECTORY_BYTES;
  const first = Math.max(0, last - MAX_COMMENT_BYTES);
  for (let at = last; at >= first; at--) {
    if (view.getUint32(at, true) !== END_OF_DIRECTORY) continue;
    if (at + END_OF_DIRECTORY_BYTES + view.getUint16(at + 20, true) <= view.byteLength) return at;
  }
  return null;
}

/** The entry's compressed bytes, located through its local header. Null when they are not all there. */
function entryData({
  bytes,
  entry,
}: {
  bytes: Uint8Array<ArrayBuffer>;
  entry: ZipEntry;
}): Uint8Array<ArrayBuffer> | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const { offset } = entry;
  if (offset + LOCAL_HEADER_BYTES > bytes.byteLength || view.getUint32(offset, true) !== LOCAL_HEADER) return null;
  const start = offset + LOCAL_HEADER_BYTES + view.getUint16(offset + 26, true) + view.getUint16(offset + 28, true);
  const end = start + entry.compressedSize;
  return end <= bytes.byteLength ? bytes.subarray(start, end) : null;
}

/**
 * One entry's contents, exactly `entry.size` bytes of them. Null for anything else: a damaged
 * stream, an unknown method, or an entry that unpacks to more or less than it declared. That
 * exactness is the zip-bomb guard, since the caller has already capped what entries may declare.
 */
export async function readZipEntry({
  bytes,
  entry,
}: {
  bytes: Uint8Array<ArrayBuffer>;
  entry: ZipEntry;
}): Promise<Uint8Array | null> {
  const data = entryData({ bytes, entry });
  if (!data) return null;
  if (entry.method === ZIP_STORED) return data.byteLength === entry.size ? data : null;
  if (entry.method !== ZIP_DEFLATED) return null;

  let sent = 0;
  const compressed = new ReadableStream<Uint8Array<ArrayBuffer>>({
    pull(controller) {
      if (sent >= data.byteLength) return controller.close();
      controller.enqueue(data.subarray(sent, sent + INFLATE_CHUNK_BYTES));
      sent += INFLATE_CHUNK_BYTES;
    },
  });
  const reader = compressed.pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const out = new Uint8Array(entry.size);
  let filled = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (filled + value.byteLength > out.byteLength) {
        await reader.cancel();
        return null;
      }
      out.set(value, filled);
      filled += value.byteLength;
    }
  } catch {
    return null;
  }
  return filled === out.byteLength ? out : null;
}
