import { DurableObject } from 'cloudflare:workers';
import { type Ask, type BudgetVars, budgetLimits, ledgerFrom, releaseFrom, reserveFrom, utcDay } from './upload-budget';

const LEDGER_KEY = 'ledger';

/**
 * The day's upload ledger. One instance, and a Durable Object runs one call at a time with its
 * storage writes gating the reply, so two uploads racing for the last megabyte cannot both get it.
 */
export class UploadBudget extends DurableObject<BudgetVars> {
  async reserve(ask: Ask): Promise<string | null> {
    const day = utcDay(new Date());
    const ledger = ledgerFrom(await this.ctx.storage.get(LEDGER_KEY));
    const next = reserveFrom({ ledger, ask, limits: budgetLimits(this.env), day });
    if (!next) return null;
    await this.ctx.storage.put(LEDGER_KEY, next);
    return day;
  }

  async release({ day, ...ask }: Ask & { day: string }): Promise<void> {
    const ledger = ledgerFrom(await this.ctx.storage.get(LEDGER_KEY));
    const next = releaseFrom({ ledger, ask, day });
    if (next) await this.ctx.storage.put(LEDGER_KEY, next);
  }
}
