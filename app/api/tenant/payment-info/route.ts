import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getCurrentMonth } from "@/lib/utils";
import { paymentMethodsFor } from "@/lib/payment-methods";
import { recentTenantPayments } from "@/lib/tenant-payments";
import { unpaidBills, latestTrackerMonth } from "@/lib/tenant-bills";

export async function GET() {
  const session = await auth();
  const tenantId = (session?.user as any)?.tenantId;
  if (!tenantId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    include: {
      unit: { include: { property: { include: { account: true } } } },
      payments: { where: { month: getCurrentMonth() }, orderBy: { updatedAt: "desc" }, take: 1 },
    },
  });
  if (!tenant) return NextResponse.json({ error: "Not found" }, { status: 404 });

  // What the Pay page should offer: bills to pay, a payment already waiting
  // for approval, or nothing owed right now (all paid).
  const bills = await unpaidBills(tenant.id);
  const waiting = await prisma.payment.findFirst({ where: { tenantId, status: "submitted" }, select: { id: true } });
  let state: "owed" | "waiting" | "paid" = "owed";
  if (waiting) state = "waiting";
  else if (bills.length === 0) {
    const tracker = await latestTrackerMonth(tenant.id);
    const thisMonth = tenant.payments[0];
    if ((tracker && tracker.balance <= 0.004) || (!tracker && thisMonth && ["approved", "waived"].includes(thisMonth.status))) state = "paid";
  }

  return NextResponse.json({
    rentAmount: tenant.unit.rentAmount,
    currentPayment: tenant.payments[0] ?? null,
    methods: await paymentMethodsFor(tenant.unit.property.accountId),
    recent: await recentTenantPayments(tenant.id),
    // Unpaid bills on the Monthly Bill Tracker (what the invoice showed).
    state,
    bills: bills.map((b) => ({ month: b.monthLabel, items: b.items, total: b.total, dueDate: b.dueDate, invoiceUrl: b.invoiceUrl })),
    account: {
      gcashNumber: tenant.unit.property.account.gcashNumber,
      mayaNumber: tenant.unit.property.account.mayaNumber,
      bankDetails: tenant.unit.property.account.bankDetails,
    },
  });
}
