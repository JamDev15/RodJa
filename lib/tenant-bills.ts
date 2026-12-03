// A tenant's unpaid bills from the Monthly Bill Tracker: the same lines the
// emailed invoice shows (rent, electricity, water, other, previous balance).
// Used by the tenant portal, the Pay page, and to mark bills paid when the
// owner approves the tenant's payment.

import type { MonthlyLedger } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { invoiceItemsFromLedger, ledgerLines, type InvoiceItem } from "@/lib/invoices";
import { dueDateForMonth, shiftMonthKey } from "@/lib/due-dates";
import { getMonthLabel } from "@/lib/utils";
import { APP_URL } from "@/lib/email";

export interface UnpaidBill {
  ledgerId: string;
  month: string;
  monthLabel: string;
  items: InvoiceItem[];
  total: number;
  dueDate: Date;
  invoiceUrl: string | null;
  rent: number;
  electric: number;
  water: number;
}

const manilaMonth = () => new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 7);
const sum = (xs: number[]) => Math.round(xs.reduce((s, x) => s + x, 0) * 100) / 100;

/** Unpaid tracker months up to next month, oldest first. */
export async function unpaidBills(tenantId: string): Promise<UnpaidBill[]> {
  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { dueDay: true } });
  if (!tenant) return [];
  const rows = await prisma.monthlyLedger.findMany({
    where: { tenantId, month: { lte: shiftMonthKey(manilaMonth(), 1) } },
    orderBy: { month: "asc" },
  });
  const open = rows.map((l) => ({ l, items: invoiceItemsFromLedger(l) })).filter((x) => x.items.length > 0);
  if (open.length === 0) return [];
  const invoices = await prisma.invoice.findMany({
    where: { tenantId, type: "invoice", ledgerId: { in: open.map((x) => x.l.id) } },
    orderBy: { createdAt: "desc" },
    select: { ledgerId: true, token: true, dueDate: true },
  });
  return open.map(({ l, items }) => {
    const inv = invoices.find((i) => i.ledgerId === l.id);
    const of = (re: RegExp) => sum(items.filter((i) => re.test(i.label)).map((i) => i.amount));
    return {
      ledgerId: l.id,
      month: l.month,
      monthLabel: getMonthLabel(l.month),
      items,
      total: sum(items.map((i) => i.amount)),
      dueDate: inv?.dueDate ?? dueDateForMonth(l.month, tenant.dueDay),
      invoiceUrl: inv ? `${APP_URL}/docs/${inv.token}` : null,
      rent: of(/^Rent/),
      electric: of(/^Electric/),
      water: of(/^Water/),
    };
  });
}

/**
 * Marks the unpaid bills on these tracker months as paid (owner approved the
 * tenant's payment). Bills already paid are left alone. Returns how many
 * months changed.
 */
export async function settleLedgers(tenantId: string, ledgerIds: unknown): Promise<number> {
  if (!Array.isArray(ledgerIds) || ledgerIds.length === 0) return 0;
  const rows = await prisma.monthlyLedger.findMany({ where: { tenantId, id: { in: ledgerIds.filter((x): x is string => typeof x === "string") } } });
  let changed = 0;
  for (const l of rows) {
    const data = settleData(l);
    if (Object.keys(data).length === 0) continue;
    await prisma.monthlyLedger.update({ where: { id: l.id }, data });
    changed++;
  }
  return changed;
}

function settleData(l: MonthlyLedger) {
  const data: Record<string, unknown> = {};
  const bills = [
    ["rent", l.rentAmount, l.rentPaidAmount, l.rentPaid],
    ["electric", l.electricAmount, l.electricPaidAmount, l.electricPaid],
    ["water", l.waterAmount, l.waterPaidAmount, l.waterPaid],
    ["other", l.otherAmount, l.otherPaidAmount, l.otherPaid],
  ] as const;
  for (const [k, billed, paidAmt, paid] of bills) {
    if (!billed) continue;
    const owed = paidAmt != null ? billed - paidAmt : paid ? 0 : billed;
    if (owed <= 0.004) continue;
    data[`${k}Paid`] = true;
    data[`${k}PaidAmount`] = null;
  }
  if (l.balance > 0 && !l.balancePaid) data.balancePaid = true;
  return data;
}

export interface TrackerMonth {
  month: string;
  monthLabel: string;
  lines: { label: string; amount: number; balance: number; settled: boolean }[];
  total: number;
  balance: number;
  dueDate: Date;
}

/**
 * This month's bills on the Monthly Bill Tracker (or the latest month that
 * has any), paid or not: rent, electricity, water and other, each with what's
 * left on it. Shown on the portal home once everything is paid, so the tenant
 * still sees the full month, not just the rent.
 */
export async function latestTrackerMonth(tenantId: string): Promise<TrackerMonth | null> {
  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { dueDay: true } });
  if (!tenant) return null;
  const rows = await prisma.monthlyLedger.findMany({
    where: { tenantId, month: { lte: shiftMonthKey(manilaMonth(), 1) } },
    orderBy: { month: "desc" },
    take: 6,
  });
  const now = manilaMonth();
  const pick = rows.find((l) => l.month === now && ledgerLines(l).length > 0) ?? rows.find((l) => ledgerLines(l).length > 0);
  if (!pick) return null;
  const lines = ledgerLines(pick);
  return {
    month: pick.month,
    monthLabel: getMonthLabel(pick.month),
    lines,
    total: sum(lines.map((l) => l.amount)),
    balance: sum(lines.map((l) => l.balance)),
    dueDate: dueDateForMonth(pick.month, tenant.dueDay),
  };
}
