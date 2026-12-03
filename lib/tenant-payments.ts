// Payments tenants submit from the portal (proof of GCash / Maya / bank /
// cash). Every submission becomes its own record on the owner's Payments
// page: an earlier submitted or approved payment is never overwritten.

import { prisma } from "@/lib/prisma";
import { getCurrentMonth } from "@/lib/utils";
import { dueDateForMonth } from "@/lib/due-dates";
import { unpaidBills } from "@/lib/tenant-bills";

export async function recordTenantPayment(tenantId: string, input: { method: string; proofUrl: string | null; notes?: string | null }) {
  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId }, include: { unit: true } });
  if (!tenant) return null;
  const month = getCurrentMonth();
  // With bills on the Monthly Bill Tracker, the payment is for those (what the
  // invoice showed); approving it marks them paid. Otherwise it's the rent.
  const bills = await unpaidBills(tenantId);
  const fromBills = bills.length > 0
    ? {
        amount: Math.round(bills.reduce((s, b) => s + b.total, 0) * 100) / 100,
        rentAmount: bills.reduce((s, b) => s + b.rent, 0) || null,
        electricAmount: bills.reduce((s, b) => s + b.electric, 0) || null,
        waterAmount: bills.reduce((s, b) => s + b.water, 0) || null,
        ledgerIds: bills.map((b) => b.ledgerId),
      }
    : {};
  const data = { status: "submitted", proofUrl: input.proofUrl, method: input.method, notes: input.notes || null, ...fromBills };

  // Fill in this month's unpaid placeholder (created by reminders) if there is one…
  const placeholder = await prisma.payment.findFirst({
    where: { tenantId, month, status: { in: ["pending", "late"] }, proofUrl: null },
    orderBy: { createdAt: "asc" },
  });
  if (placeholder) return prisma.payment.update({ where: { id: placeholder.id }, data });

  // …otherwise add a new payment, keeping earlier ones as they are.
  return prisma.payment.create({
    data: { tenantId, amount: tenant.unit.rentAmount, month, dueDate: bills[0]?.dueDate ?? dueDateForMonth(month, tenant.dueDay), ...data },
  });
}

/** The tenant's recent payments, newest first, for their Pay page. */
export function recentTenantPayments(tenantId: string, take = 12) {
  return prisma.payment.findMany({
    where: { tenantId },
    orderBy: { createdAt: "desc" },
    take,
    select: { id: true, month: true, amount: true, status: true, method: true, createdAt: true, rejectedReason: true },
  });
}
