/**
 * What all uploads together may write to R2 per UTC day, counted exactly by one Durable Object
 * (`upload-budget-object.ts`): the per-IP limiters are per location and bound nobody who spreads out.
 */

import { z } from 'zod/mini';
import type { Refusal } from './uploads';

export interface Spend {
  bytes: number;
  /** Objects written: each a billed R2 Class A operation. */
  puts: number;
}

/** Raised or lowered in `wrangler.jsonc` `vars`, no code change. Zero pauses uploads outright. */
export const DEFAULT_DAILY_BYTES = 2 * 1024 * 1024 * 1024;
export const DEFAULT_DAILY_PUTS = 50_000;
/** Pages and zips' share of the above, so one sender of valid zips cannot starve screenshots and voice notes. */
export const DEFAULT_DAILY_SITE_BYTES = 500 * 1024 * 1024;
export const DEFAULT_DAILY_SITE_PUTS = 10_000;

/** Videos to review spend from a day of their own, so a few of them cannot refuse everybody's screenshots. */
export const DEFAULT_DAILY_CLIP_BYTES = 5 * 1024 * 1024 * 1024;

export interface BudgetVars {
  UPLOAD_DAILY_CLIP_BYTES?: string | number;
  UPLOAD_DAILY_BYTES?: string | number;
  UPLOAD_DAILY_PUTS?: string | number;
  UPLOAD_DAILY_SITE_BYTES?: string | number;
  UPLOAD_DAILY_SITE_PUTS?: string | number;
}

/** A spend, and whether it is a page or zip, which counts against `site` too, or a video, which has its own ledger. */
export interface Ask extends Spend {
  site: boolean;
  clip?: boolean;
}

export interface Limits extends Spend {
  site: Spend;
}

const ZERO: Spend = { bytes: 0, puts: 0 };

const limitFrom = ({ raw, fallback }: { raw: string | number | undefined; fallback: number }): number => {
  const value = Number(raw);
  return raw !== '' && Number.isFinite(value) && value >= 0 ? value : fallback;
};

export const budgetLimits = (env: BudgetVars): Limits => ({
  bytes: limitFrom({ raw: env.UPLOAD_DAILY_BYTES, fallback: DEFAULT_DAILY_BYTES }),
  puts: limitFrom({ raw: env.UPLOAD_DAILY_PUTS, fallback: DEFAULT_DAILY_PUTS }),
  site: {
    bytes: limitFrom({ raw: env.UPLOAD_DAILY_SITE_BYTES, fallback: DEFAULT_DAILY_SITE_BYTES }),
    puts: limitFrom({ raw: env.UPLOAD_DAILY_SITE_PUTS, fallback: DEFAULT_DAILY_SITE_PUTS }),
  },
});

export const clipLimits = (env: BudgetVars): Limits => ({
  bytes: limitFrom({ raw: env.UPLOAD_DAILY_CLIP_BYTES, fallback: DEFAULT_DAILY_CLIP_BYTES }),
  puts: DEFAULT_DAILY_PUTS,
  site: ZERO,
});

export const utcDay = (now: Date): string => now.toISOString().slice(0, 10);

export interface Ledger extends Spend {
  day: string;
  site: Spend;
}

const spendSchema = z.object({ bytes: z.number(), puts: z.number() });
const storedLedgerSchema = z.object({ day: z.string(), ...spendSchema.shape, site: z.optional(spendSchema) });

/** What storage holds, read as a ledger. One written before pages and zips had a share keeps its totals. */
export function ledgerFrom(stored: unknown): Ledger | undefined {
  const parsed = storedLedgerSchema.safeParse(stored);
  return parsed.success ? { ...parsed.data, site: parsed.data.site ?? ZERO } : undefined;
}
const plus = (a: Spend, b: Spend): Spend => ({ bytes: a.bytes + b.bytes, puts: a.puts + b.puts });
const minus = (a: Spend, b: Spend): Spend => ({
  bytes: Math.max(0, a.bytes - b.bytes),
  puts: Math.max(0, a.puts - b.puts),
});
const within = (spend: Spend, limit: Spend): boolean => spend.bytes <= limit.bytes && spend.puts <= limit.puts;

/** The ledger after `ask` is taken from `day`, or null when any limit would be passed. A new day starts from zero. */
export function reserveFrom({
  ledger,
  ask,
  limits,
  day,
}: {
  ledger: Ledger | undefined;
  ask: Ask;
  limits: Limits;
  day: string;
}): Ledger | null {
  const spent = ledger?.day === day ? ledger : { day, ...ZERO, site: ZERO };
  const site = ask.site ? plus(spent.site, ask) : spent.site;
  const next = { day, ...plus(spent, ask), site };
  return within(next, limits) && within(site, limits.site) ? next : null;
}

/** The ledger with `ask` counted back out. One reserved on an earlier day is already forgotten. */
export function releaseFrom({
  ledger,
  ask,
  day,
}: {
  ledger: Ledger | undefined;
  ask: Ask;
  day: string;
}): Ledger | undefined {
  if (ledger?.day !== day) return ledger;
  return { day, ...minus(ledger, ask), site: ask.site ? minus(ledger.site, ask) : ledger.site };
}

/** Narrowed from `DurableObjectStub<UploadBudget>` so a test's fake can stand in for the binding. */
export interface BudgetStub {
  /** The day the spend was counted on, or null when the day's budget cannot cover it. */
  reserve(ask: Ask): Promise<string | null>;
  release(spend: Ask & { day: string }): Promise<void>;
}

export interface BudgetNamespace {
  idFromName(name: string): DurableObjectId;
  get(id: DurableObjectId): BudgetStub;
}

/** One object per ledger for the whole product: the point is a single count. */
const ledgerName = ({ clip }: Ask): string => (clip ? 'clips' : 'global');

export interface Reservation {
  /** Hands back `part` of the reservation, all of it by default. Only the first call counts. */
  release(part?: Spend): Promise<void>;
}

/**
 * Runs `write` once `ask` fits today's budget, handing the room back if it throws; null when the
 * day is spent. Every R2 write goes through here, so the count is what R2 actually holds.
 */
export async function withReservation<T>(
  { env, ask }: { env: { UPLOAD_BUDGET: BudgetNamespace }; ask: Ask },
  write: (reservation: Reservation) => Promise<T>,
): Promise<T | null> {
  const stub = env.UPLOAD_BUDGET.get(env.UPLOAD_BUDGET.idFromName(ledgerName(ask)));
  const day = await stub.reserve(ask);
  if (day === null) return null;
  let released = false;
  const reservation: Reservation = {
    release: async (part = ask) => {
      if (released) return;
      released = true;
      await stub.release({ ...ask, ...part, day });
    },
  };
  try {
    return await write(reservation);
  } catch (err) {
    await reservation.release();
    throw err;
  }
}

export const BUDGET_SPENT: Refusal = {
  status: 503,
  message: "Today's upload limit has been reached. Try again tomorrow.",
};
