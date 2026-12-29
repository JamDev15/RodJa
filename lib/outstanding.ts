import { prisma } from "@/lib/prisma";
import { getCurrentMonth } from "@/lib/utils";
import { computeUnpaidRows, type UnpaidRow } from "@/lib/unpaid";
import { statementTenantIds, statementUnpaidRows } from "@/lib/unified-bills";
import { ledgerRentSettled } from "@/lib/money-summary";

/**
 * Everyone who still owes for the current month, most overdue first. Same rules
 * as the Dashboard cards: rent marked paid in the Monthly Bill Tracker isn't
 * unpaid, and Statements & billing tenants come from their statements.
 * Used by the Outstanding payments page and the Android app.
 */
export async function outstandingForAccount(accountId: string, now = new Date()) {
  const currentMonth = getCurrentMonth();
  const [tenants, currentMonthPayments] = await Promise.all([
    prisma.tenant.findMany({
      where: { isActive: true, unit: { property: { accountId } } },
      include: { unit: { include: { property: true } } },
    }),
    prisma.payment.findMany({
      where: { month: currentMonth, tenant: { unit: { property: { accountId } } } },
    }),
  ]);
  const onStatements = await statementTenantIds(accountId);
  const ledgers = await prisma.monthlyLedger.findMany({ where: { tenantId: { in: tenants.map((t) => t.id) }, month: currentMonth } });
  const settled = new Set(ledgers.filter((l) => ledgerRentSettled(l)).map((l) => l.tenantId));
  const rows: UnpaidRow[] = [
    ...computeUnpaidRows(tenants.filter((t) => !onStatements.has(t.id)), currentMonthPayments, currentMonth, now).filter((r) => !settled.has(r.tenantId)),
    ...(await statementUnpaidRows(tenants.filter((t) => onStatements.has(t.id)), currentMonth, now)),
  ].sort((a, b) => b.daysOverdue - a.daysOverdue);
  return { currentMonth, tenants, onStatements, rows };
}
