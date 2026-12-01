// Outstanding amounts in the Monthly Bill Tracker. Pure (no database), so the
// tenant page (client) and the dashboard (server) add up the same way.

export interface LedgerBalanceEntry {
  month: string;
  rentAmount: number;
  rentPaidAmount: number | null;
  rentPaid: boolean;
  electricAmount: number | null;
  electricPaidAmount: number | null;
  electricPaid: boolean;
  waterAmount: number | null;
  waterPaidAmount: number | null;
  waterPaid: boolean;
  otherAmount: number | null;
  otherPaidAmount: number | null;
  otherPaid: boolean;
  balance: number;
  balancePaid: boolean;
}

/** Per-bill balance = billed − paid (0 if paid in full or overpaid). */
export function billBalance(billed: number | null, paid: number | null, isPaid: boolean): number {
  if (!billed) return 0;
  if (paid != null) return Math.max(0, billed - paid);
  return isPaid ? 0 : billed;
}

export function entryBreakdown(e: LedgerBalanceEntry) {
  return {
    rent: billBalance(e.rentAmount, e.rentPaidAmount, e.rentPaid),
    electric: billBalance(e.electricAmount, e.electricPaidAmount, e.electricPaid),
    water: billBalance(e.waterAmount, e.waterPaidAmount, e.waterPaid),
    other: billBalance(e.otherAmount, e.otherPaidAmount, e.otherPaid),
    carry: e.balancePaid ? 0 : e.balance,
  };
}

export function entryTotalBalance(e: LedgerBalanceEntry): number {
  const b = entryBreakdown(e);
  return b.rent + b.electric + b.water + b.other + b.carry;
}

export function entryTotalBilled(e: LedgerBalanceEntry): number {
  return (e.rentAmount || 0) + (e.electricAmount || 0) + (e.waterAmount || 0) + (e.otherAmount || 0) + (e.balance || 0);
}

/**
 * A tenant's outstanding total across the tracker's months (move-in month to
 * this month), with a per-bill breakdown. Matches "Total outstanding" on the
 * tenant page.
 */
export function tenantOutstanding(entries: LedgerBalanceEntry[], fromMonth: string, toMonth: string) {
  const total = { rent: 0, electric: 0, water: 0, other: 0, carry: 0, all: 0, months: 0 };
  for (const e of entries) {
    if (e.month < fromMonth || e.month > toMonth) continue;
    const b = entryBreakdown(e);
    const sum = b.rent + b.electric + b.water + b.other + b.carry;
    if (sum <= 0) continue;
    total.rent += b.rent;
    total.electric += b.electric;
    total.water += b.water;
    total.other += b.other;
    total.carry += b.carry;
    total.all += sum;
    total.months++;
  }
  return total;
}
