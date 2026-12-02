// What a tenant has paid and still owes, counting both ways owners record
// money: payments approved on the Payments page, and bills marked paid in
// the Monthly Bill Tracker. Per tenant and month the larger of the two is
// used, so a payment recorded in both places isn't counted twice.

import type { MonthlyLedger, Payment } from "@prisma/client";
import { receiptItemsFromLedger } from "@/lib/invoices";
import { entryBreakdown } from "@/lib/ledger-balance";

type Pay = Pick<Payment, "tenantId" | "month" | "status" | "amount">;
type Ledger = MonthlyLedger;

const sum = (xs: number[]) => xs.reduce((s, x) => s + x, 0);
const key = (tenantId: string, month: string) => `${tenantId}|${month}`;

export function ledgerPaid(l: Ledger): number {
  return sum(receiptItemsFromLedger(l).map((i) => i.amount));
}
export function ledgerUnpaid(l: Ledger): number {
  const b = entryBreakdown(l);
  return Math.max(0, b.rent + b.electric + b.water + b.other + b.carry);
}

/** Paid per tenant+month: max(approved payments, marked paid in the tracker). */
export function paidByTenantMonth(payments: Pay[], ledgers: Ledger[]): Map<string, number> {
  const fromPayments = new Map<string, number>();
  for (const p of payments) if (p.status === "approved") fromPayments.set(key(p.tenantId, p.month), (fromPayments.get(key(p.tenantId, p.month)) ?? 0) + p.amount);
  const out = new Map(fromPayments);
  for (const l of ledgers) {
    const k = key(l.tenantId, l.month);
    out.set(k, Math.max(out.get(k) ?? 0, ledgerPaid(l)));
  }
  return out;
}

/** Still owed per tenant+month: max(payments waiting/unpaid, unpaid bills in the tracker). */
export function pendingByTenantMonth(payments: Pay[], ledgers: Ledger[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const p of payments) if (p.status === "pending" || p.status === "submitted" || p.status === "late") out.set(key(p.tenantId, p.month), (out.get(key(p.tenantId, p.month)) ?? 0) + p.amount);
  for (const l of ledgers) {
    const k = key(l.tenantId, l.month);
    out.set(k, Math.max(out.get(k) ?? 0, ledgerUnpaid(l)));
  }
  return out;
}

/** Totals for one tenant (tenant page "Total Paid" / "Pending"). */
export function tenantTotals(payments: Pay[], ledgers: Ledger[], uptoMonth?: string) {
  const inRange = (m: string) => !uptoMonth || m <= uptoMonth;
  return {
    paid: sum([...paidByTenantMonth(payments, ledgers)].filter(([k]) => inRange(k.split("|")[1])).map(([, v]) => v)),
    pending: sum([...pendingByTenantMonth(payments, ledgers)].filter(([k]) => inRange(k.split("|")[1])).map(([, v]) => v)),
  };
}

/** A tenant's rent for `month` is settled in the tracker (paid in full, or nothing billed). */
export function ledgerRentSettled(l: Ledger | undefined): boolean {
  if (!l) return false;
  const b = entryBreakdown(l);
  return l.rentAmount > 0 && b.rent <= 0.004;
}
