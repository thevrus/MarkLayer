import { describe, expect, mock, test } from 'bun:test';
import { FakeDurableObjectState } from './test-env';
import { budgetLimits, DEFAULT_DAILY_BYTES, DEFAULT_DAILY_PUTS, releaseFrom, reserveFrom } from './upload-budget';

mock.module('cloudflare:workers', () => ({
  DurableObject: class {
    ctx: unknown;
    env: unknown;
    constructor(ctx: unknown, env: unknown) {
      this.ctx = ctx;
      this.env = env;
    }
  },
}));
const { UploadBudget } = await import('./upload-budget-object');

const NONE = { bytes: 0, puts: 0 };
const limits = { bytes: 100, puts: 3, site: { bytes: 100, puts: 3 } };
const DAY = '2026-11-30';

describe('the day ledger', () => {
  test('grants up to the limit exactly and refuses the first byte or write past it', () => {
    const full = reserveFrom({ ledger: undefined, ask: { bytes: 100, puts: 3, site: false }, limits, day: DAY });
    expect(full).toEqual({ day: DAY, bytes: 100, puts: 3, site: NONE });
    const near = { day: DAY, bytes: 99, puts: 2, site: NONE };
    expect(reserveFrom({ ledger: near, ask: { bytes: 2, puts: 1, site: false }, limits, day: DAY })).toBeNull();
    expect(reserveFrom({ ledger: near, ask: { bytes: 1, puts: 2, site: false }, limits, day: DAY })).toBeNull();
    expect(reserveFrom({ ledger: near, ask: { bytes: 1, puts: 1, site: false }, limits, day: DAY })).not.toBeNull();
  });

  test('a new day starts from zero, and a release from yesterday changes nothing', () => {
    const spent = { day: DAY, bytes: 100, puts: 3, site: NONE };
    expect(reserveFrom({ ledger: spent, ask: { bytes: 5, puts: 1, site: false }, limits, day: '2026-12-01' })).toEqual({
      day: '2026-12-01',
      bytes: 5,
      puts: 1,
      site: NONE,
    });
    expect(releaseFrom({ ledger: spent, ask: { bytes: 50, puts: 1, site: false }, day: '2026-11-29' })).toBe(spent);
    expect(releaseFrom({ ledger: spent, ask: { bytes: 50, puts: 1, site: false }, day: DAY })).toEqual({
      day: DAY,
      bytes: 50,
      puts: 2,
      site: NONE,
    });
  });

  test('limits come from vars, a bad one falls back, and zero is a pause not a default', () => {
    expect(budgetLimits({})).toMatchObject({ bytes: DEFAULT_DAILY_BYTES, puts: DEFAULT_DAILY_PUTS });
    expect(budgetLimits({ UPLOAD_DAILY_BYTES: 1000, UPLOAD_DAILY_PUTS: '7' })).toMatchObject({ bytes: 1000, puts: 7 });
    expect(budgetLimits({ UPLOAD_DAILY_BYTES: 'lots', UPLOAD_DAILY_PUTS: -1 })).toMatchObject({
      bytes: DEFAULT_DAILY_BYTES,
      puts: DEFAULT_DAILY_PUTS,
    });
    expect(budgetLimits({ UPLOAD_DAILY_BYTES: 0 }).bytes).toBe(0);
  });
});

describe('the page and zip share', () => {
  const capped = { bytes: 100, puts: 10, site: { bytes: 40, puts: 2 } };
  const empty = undefined;

  test('a page or zip must fit its own share and the whole; other uploads only the whole', () => {
    expect(
      reserveFrom({ ledger: empty, ask: { bytes: 41, puts: 1, site: true }, limits: capped, day: DAY }),
    ).toBeNull();
    expect(
      reserveFrom({ ledger: empty, ask: { bytes: 41, puts: 1, site: false }, limits: capped, day: DAY }),
    ).not.toBeNull();
    const fullOfFiles = reserveFrom({
      ledger: empty,
      ask: { bytes: 90, puts: 1, site: false },
      limits: capped,
      day: DAY,
    });
    expect(fullOfFiles).not.toBeNull();
    expect(
      reserveFrom({
        ledger: fullOfFiles ?? undefined,
        ask: { bytes: 20, puts: 1, site: true },
        limits: capped,
        day: DAY,
      }),
    ).toBeNull();
  });

  test('a released page frees its share as well as the whole', () => {
    const held = reserveFrom({ ledger: empty, ask: { bytes: 40, puts: 2, site: true }, limits: capped, day: DAY });
    const back = releaseFrom({ ledger: held ?? undefined, ask: { bytes: 40, puts: 2, site: true }, day: DAY });
    expect(
      reserveFrom({ ledger: back, ask: { bytes: 40, puts: 2, site: true }, limits: capped, day: DAY }),
    ).not.toBeNull();
  });
});

describe('UploadBudget', () => {
  const vars = { UPLOAD_DAILY_BYTES: 100, UPLOAD_DAILY_PUTS: 10 };

  test('refuses at the edge, takes a failed write back, and keeps its count across an eviction', async () => {
    const kv = new Map<string, unknown>();
    const budget = new UploadBudget(new FakeDurableObjectState({ sockets: [], tags: [], kv }), vars);
    const day = await budget.reserve({ bytes: 60, puts: 1, site: false });
    expect(day).not.toBeNull();
    expect(await budget.reserve({ bytes: 41, puts: 1, site: false })).toBeNull();

    // The same count from a fresh instance: what was reserved was written down.
    const woken = new UploadBudget(new FakeDurableObjectState({ sockets: [], tags: [], kv }), vars);
    expect(await woken.reserve({ bytes: 41, puts: 1, site: false })).toBeNull();
    await woken.release({ bytes: 60, puts: 1, site: false, day: day ?? '' });
    expect(await woken.reserve({ bytes: 100, puts: 1, site: false })).not.toBeNull();
    expect(await woken.reserve({ bytes: 1, puts: 1, site: false })).toBeNull();
  });

  test('a ledger stored before pages and zips had their own share still counts, and does not throw', async () => {
    const day = new Date().toISOString().slice(0, 10);
    const kv = new Map<string, unknown>([['ledger', { day, bytes: 90, puts: 1 }]]);
    const budget = new UploadBudget(new FakeDurableObjectState({ sockets: [], tags: [], kv }), vars);
    expect(await budget.reserve({ bytes: 11, puts: 1, site: true })).toBeNull();
    expect(await budget.reserve({ bytes: 10, puts: 1, site: true })).not.toBeNull();
  });
});
