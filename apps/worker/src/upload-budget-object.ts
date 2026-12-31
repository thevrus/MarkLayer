import { DurableObject } from 'cloudflare:workers';
import {
  type Ask,
  type BudgetVars,
  budgetLimits,
  clipLimits,
  ledgerFrom,
  releaseFrom,
  reserveFrom,
  utcDay,
} from './upload-budget';

const LEDGER_KEY = 'ledger';

/**
 * A day's upload ledger, one instance for videos and one for the rest. A Durable Object runs one call
 * at a time with its storage writes gating the reply, so two uploads racing for the last megabyte cannot both get it.
 */
export class UploadBudget extends DurableObject<BudgetVars> {
  async reserve(ask: Ask): Promise<string | null> {
    const day = utcDay(new Date());
    const ledger = ledgerFrom(await this.ctx.storage.get(LEDGER_KEY));
    const limits = ask.clip ? clipLimits(this.env) : budgetLimits(this.env);
    const next = reserveFrom({ ledger, ask, limits, day });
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
