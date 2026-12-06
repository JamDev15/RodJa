import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { paymentMethodsFor } from "@/lib/payment-methods";
import { recentTenantPayments } from "@/lib/tenant-payments";
import { tenantPortalBilling } from "@/lib/tenant-bills";

export async function GET() {
  const session = await auth();
  const tenantId = (session?.user as any)?.tenantId;
  if (!tenantId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    include: {
      unit: { include: { property: { include: { account: true } } } },
    },
  });
  if (!tenant) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const billing = await tenantPortalBilling(tenant.id);
  if (!billing) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { bills, rentAmount, currentPayment, settled } = billing;
  const waiting = await prisma.payment.findFirst({ where: { tenantId, status: "submitted" }, select: { id: true } });
  const state = waiting ? "waiting" : bills.length || rentAmount > 0 ? "owed" : settled ? "paid" : "upcoming";

  return NextResponse.json({
    rentAmount,
    currentPayment,
    methods: await paymentMethodsFor(tenant.unit.property.accountId),
    recent: await recentTenantPayments(tenant.id),
    // Unpaid bills on the Monthly Bill Tracker (what the invoice showed).
    state,
    canSubmit: bills.length > 0 || billing.rentAmountToSubmit > 0,
    bills: bills.map((b) => ({ month: b.monthLabel, items: b.items, total: b.total, dueDate: b.dueDate, invoiceUrl: b.invoiceUrl })),
    account: {
      gcashNumber: tenant.unit.property.account.gcashNumber,
      mayaNumber: tenant.unit.property.account.mayaNumber,
      bankDetails: tenant.unit.property.account.bankDetails,
    },
  });
}
