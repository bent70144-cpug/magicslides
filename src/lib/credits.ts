import { db } from '@/lib/db';

// Presentation-credit ledger. Mirrors the tech-stack doc's credit design:
// signed ledger rows instead of a counter, reserve before generation, refund
// the exact reserve on failure, monthly plan limit enforced at reserve time.
// (Dodo-payment webhooks would later insert positive top-up rows.)

export const PLAN_NAME = 'Free';
export const PLAN_MONTHLY = 30; // presentations per calendar month

export interface CreditSummary {
  plan: typeof PLAN_NAME;
  limit: number;
  used: number;
  remaining: number;
  /** first millisecond of the current month — when the window resets */
  resetsAt: string;
}

export interface LedgerEntry {
  delta: number;
  createdAt: Date | string;
}

/** Pure: monthly usage from ledger rows at a given instant. */
export function summarizeEntries(entries: LedgerEntry[], now = new Date()): { used: number; remaining: number; resetsAt: Date } {
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const used = entries
    .filter(e => new Date(e.createdAt) >= monthStart)
    .reduce((sum, e) => sum - e.delta, 0); // debits are -1, refunds +1
  return {
    used,
    remaining: Math.max(0, PLAN_MONTHLY - used),
    resetsAt: new Date(now.getFullYear(), now.getMonth() + 1, 1),
  };
}

/** Current month summary straight from the ledger. */
export async function creditSummary(now = new Date()): Promise<CreditSummary> {
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const entries = await db.creditEntry.findMany({ where: { createdAt: { gte: monthStart } } });
  const { used, remaining, resetsAt } = summarizeEntries(entries, now);
  return { plan: PLAN_NAME, limit: PLAN_MONTHLY, used, remaining, resetsAt: resetsAt.toISOString() };
}

/** Reserve one presentation credit. Returns false when the plan is exhausted. */
export async function reserveCredit(reason: string, now = new Date()): Promise<boolean> {
  const { remaining } = await creditSummary(now);
  if (remaining <= 0) return false;
  await db.creditEntry.create({ data: { delta: -1, reason: `generate: ${reason}` } });
  return true;
}

/** Refund a reservation that failed to produce a document. */
export async function refundCredit(reason: string): Promise<void> {
  await db.creditEntry.create({ data: { delta: 1, reason: `refund: ${reason}` } });
}
