// One view of a tenant's bills, whichever way the property bills:
//   - Monthly Bill Tracker (MonthlyLedger rows typed per month), or
//   - Statements & billing (posted Charges, paid through approved
//     RentPayments and their allocations).
// The Dashboard, reminders, the month-end report and the tenant portal read
// bills through here, so both ways show up everywhere the same way.

import { prisma } from "@/lib/prisma";
import type { UnpaidRow } from "@/lib/unpaid";
import { daysBetween, dueDateForMonth } from "@/lib/due-dates";
import { chargeKind, type BillKind } from "@/lib/money-received";
import { fromDbDate } from "@/lib/collections/calendar";
import { netOf, outstandingOf } from "@/lib/collections/statement-math";

export const BILL_KINDS: BillKind[] = ["rent", "electric", "water", "other"];
export type Breakdown = Record<BillKind, number>;
export const emptyBreakdown = (): Breakdown => ({ rent: 0, electric: 0, water: 0, other: 0 });

export interface StatementMonth {
  /** That month's charges: amount and what's still unpaid, per bill. */
  lines: Record<BillKind, { amount: number; unpaid: number }>;
  /** Still unpaid from earlier billing months, per bill. */
  earlier: Breakdown & { all: number };
  /** Earliest due date of the month's charges (Manila calendar day, as a UTC-midnight Date). */
  due: Date | null;
  /** A payment proof is waiting for the office to review it. */
  waiting: boolean;
  /** Approved money not yet applied to any charge (credit). */
  credit: number;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Tenants of the account whose property bills with Statements & billing. */
export async function statementTenantIds(accountId: string): Promise<Set<string>> {
  const profiles = await prisma.billingProfile.findMany({ where: { accountId, enabled: true }, select: { propertyId: true } });
  if (profiles.length === 0) return new Set();
  const tenants = await prisma.tenant.findMany({
    where: { unit: { propertyId: { in: profiles.map((p) => p.propertyId) } } },
    select: { id: true },
  });
  return new Set(tenants.map((t) => t.id));
}

/** Is this one tenant on Statements & billing? */
export async function usesStatements(tenantId: string): Promise<boolean> {
  const t = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { unit: { select: { propertyId: true } } } });
  if (!t) return false;
  const p = await prisma.billingProfile.findUnique({ where: { propertyId: t.unit.propertyId }, select: { enabled: true } });
  return !!p?.enabled;
}

/**
 * Statements & billing tenants' bills for `month` (billing month "YYYY-MM"),
 * with what's still unpaid from earlier months. Only posted (issued) charges
 * count, as on statements.
 */
export async function statementMonths(tenantIds: string[], month: string): Promise<Map<string, StatementMonth>> {
  const out = new Map<string, StatementMonth>();
  if (tenantIds.length === 0) return out;
  const [charges, pending, payments] = await Promise.all([
    prisma.charge.findMany({
      where: { tenantId: { in: tenantIds }, status: "POSTED", billingMonth: { lte: month } },
      include: { adjustments: { where: { reversedAt: null } }, allocations: { where: { reversedAt: null } } },
    }),
    prisma.rentPayment.findMany({ where: { tenantId: { in: tenantIds }, status: "PENDING" }, select: { tenantId: true } }),
    prisma.rentPayment.findMany({
      where: { tenantId: { in: tenantIds }, status: "APPROVED" },
      select: { tenantId: true, amountCentavos: true, allocations: { where: { reversedAt: null }, select: { amountCentavos: true } } },
    }),
  ]);
  const waiting = new Set(pending.map((p) => p.tenantId));
  for (const id of tenantIds) {
    out.set(id, {
      lines: { rent: { amount: 0, unpaid: 0 }, electric: { amount: 0, unpaid: 0 }, water: { amount: 0, unpaid: 0 }, other: { amount: 0, unpaid: 0 } },
      earlier: { ...emptyBreakdown(), all: 0 },
      due: null,
      waiting: waiting.has(id),
      credit: 0,
    });
  }
  for (const c of charges) {
    const m = out.get(c.tenantId)!;
    const line = {
      type: c.type,
      grossCentavos: c.amountCentavos,
      adjustmentsCentavos: c.adjustments.reduce((s, a) => s + a.amountCentavos, 0),
      allocatedCentavos: c.allocations.reduce((s, a) => s + a.amountCentavos, 0),
    };
    const kind = chargeKind(c.type);
    const net = netOf(line) / 100;
    const unpaid = outstandingOf(line) / 100;
    if (c.billingMonth === month) {
      m.lines[kind].amount = r2(m.lines[kind].amount + net);
      m.lines[kind].unpaid = r2(m.lines[kind].unpaid + unpaid);
      const d = new Date(`${fromDbDate(c.dueDate)}T00:00:00Z`);
      if (!m.due || d < m.due) m.due = d;
    } else if (unpaid > 0) {
      m.earlier[kind] = r2(m.earlier[kind] + unpaid);
      m.earlier.all = r2(m.earlier.all + unpaid);
    }
  }
  for (const p of payments) {
    const m = out.get(p.tenantId);
    if (!m) continue;
    const applied = p.allocations.reduce((s, a) => s + a.amountCentavos, 0);
    m.credit = r2(m.credit + Math.max(0, p.amountCentavos - applied) / 100);
  }
  return out;
}

/** Statements & billing payments waiting for review in an account. */
export function pendingStatementPayments(accountId: string): Promise<number> {
  return prisma.rentPayment.count({ where: { accountId, status: "PENDING", tenant: { deletedAt: null } } });
}

/**
 * Who hasn't paid, for Statements & billing tenants (same shape as the
 * Monthly Bill Tracker rows): this month's unpaid charges plus anything
 * still unpaid from before. Paid-up tenants are left out.
 */
export async function statementUnpaidRows(
  tenants: { id: string; name: string; dueDay: number; unit: { unitNumber: string; property: { name: string } } }[],
  month: string,
  now: Date,
): Promise<UnpaidRow[]> {
  const bills = await statementMonths(tenants.map((t) => t.id), month);
  const rows: UnpaidRow[] = [];
  for (const t of tenants) {
    const b = bills.get(t.id);
    if (!b) continue;
    const thisMonth = BILL_KINDS.reduce((s, k) => s + b.lines[k].unpaid, 0);
    const amount = r2(thisMonth + b.earlier.all - b.credit);
    if (amount <= 0.004) continue;
    const dueDate = b.due ?? dueDateForMonth(month, t.dueDay);
    const diff = daysBetween(now, dueDate);
    rows.push({
      tenantId: t.id,
      tenantName: t.name,
      unitLabel: `${t.unit.property.name} – ${t.unit.unitNumber}`,
      amount,
      dueDate,
      status: b.waiting ? "submitted" : diff > 0 || (b.earlier.all > 0.004 && thisMonth <= 0.004) ? "late" : "pending",
      daysOverdue: diff,
    });
  }
  return rows;
}
