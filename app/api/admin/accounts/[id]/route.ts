import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { STATEMENT_BILLING_FEATURE, statementBillingVisibility } from "@/lib/statement-billing-visibility";
import { adminAccountUpdateSchema, adminAccountDeleteSchema, formatZodError } from "@/lib/validations";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  if (!session || (session.user as any)?.role !== "SUPER_ADMIN") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }

  const parsed = adminAccountUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: formatZodError(parsed.error) }, { status: 400 });
  }

  const account = await prisma.account.findUnique({ where: { id } });
  if (!account) return NextResponse.json({ error: "Not found" }, { status: 404 });

  if (parsed.data.statementBillingVisible === false && (await statementBillingVisibility(id)).activeBilling) {
    return NextResponse.json({ error: "This account has active statement billing. Reconcile and switch its property billing mode before hiding the menu." }, { status: 409 });
  }
  const updated = await prisma.$transaction(async (tx) => {
    if (parsed.data.statementBillingVisible !== undefined) await tx.accountFeature.upsert({
      where: { accountId_feature: { accountId: id, feature: STATEMENT_BILLING_FEATURE } },
      create: { accountId: id, feature: STATEMENT_BILLING_FEATURE, enabled: parsed.data.statementBillingVisible },
      update: { enabled: parsed.data.statementBillingVisible },
    });
    return tx.account.update({
      where: { id },
      data: {
        isActive: parsed.data.isActive,
        lifetimeAccess: parsed.data.lifetimeAccess,
        // Advanced billing rules: off for every account unless switched on here.
        advancedBilling: parsed.data.advancedBilling,
        // Granting lifetime access also clears the trial clock — it no
        // longer means anything once the account is exempt from it.
        trialEndsAt: parsed.data.lifetimeAccess ? null : undefined,
      },
    });
  });
  return NextResponse.json(updated);
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  if (!session || (session.user as any)?.role !== "SUPER_ADMIN") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }

  const parsed = adminAccountDeleteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: formatZodError(parsed.error) }, { status: 400 });
  }

  const account = await prisma.account.findUnique({ where: { id } });
  if (!account) return NextResponse.json({ error: "Not found" }, { status: 404 });

  // Server-side confirmation too, not just the UI dialog — the caller must
  // supply the exact account name to prove this isn't a misclick/mistake.
  if (parsed.data.confirmName !== account.name) {
    return NextResponse.json({ error: "Confirmation name does not match" }, { status: 400 });
  }

  // Hard delete, cascading through every account-scoped record. Order
  // matters — children before parents — since none of these relations are
  // configured with onDelete: Cascade at the schema level (deliberately;
  // that'd make cascades possible from any deletion path, not just this
  // one deliberate admin action). MonthlyLedger is the one exception: it
  // *is* schema-level cascade-on-Tenant, so it's cleaned up automatically
  // when the Tenant rows below are deleted.
  await prisma.$transaction([
    // Collections billing records (financial history is Restrict-protected
    // from accidental deletion, so this deliberate wipe clears it first).
    prisma.paymentAllocation.deleteMany({ where: { payment: { accountId: id } } }),
    prisma.chargeAdjustment.deleteMany({ where: { accountId: id } }),
    prisma.waterExcessProposal.deleteMany({ where: { accountId: id } }),
    prisma.electricCharge.deleteMany({ where: { accountId: id } }),
    prisma.electricReading.deleteMany({ where: { accountId: id } }),
    prisma.rentPayment.deleteMany({ where: { accountId: id } }),
    prisma.charge.deleteMany({ where: { accountId: id } }),
    prisma.statement.deleteMany({ where: { accountId: id } }),
    prisma.vecoReceipt.deleteMany({ where: { accountId: id } }),
    prisma.vecoReminderLog.deleteMany({ where: { tenantId: { in: (await prisma.tenant.findMany({ where: { unit: { property: { accountId: id } } }, select: { id: true } })).map((t) => t.id) } } }),
    prisma.storedFile.deleteMany({ where: { accountId: id } }),
    prisma.billingAuditLog.deleteMany({ where: { accountId: id } }),
    prisma.payment.deleteMany({ where: { tenant: { unit: { property: { accountId: id } } } } }),
    prisma.maintenanceUpdate.deleteMany({ where: { request: { OR: [{ accountId: id }, { tenant: { unit: { property: { accountId: id } } } }] } } }),
    prisma.maintenanceRequest.deleteMany({ where: { OR: [{ accountId: id }, { tenant: { unit: { property: { accountId: id } } } }] } }),
    prisma.threadMessage.deleteMany({ where: { thread: { accountId: id } } }),
    prisma.messageThread.deleteMany({ where: { accountId: id } }),
    prisma.occupant.deleteMany({ where: { accountId: id } }),
    prisma.tenancyChecklist.deleteMany({ where: { accountId: id } }),
    prisma.checklistTemplate.deleteMany({ where: { accountId: id } }),
    prisma.depositTransaction.deleteMany({ where: { accountId: id } }),
    prisma.leaseDocument.deleteMany({ where: { accountId: id } }),
    prisma.leaseTerm.deleteMany({ where: { accountId: id } }),
    prisma.moveOut.deleteMany({ where: { accountId: id } }),
    prisma.pettyCashTransaction.deleteMany({ where: { accountId: id } }),
    prisma.utilityBill.deleteMany({ where: { accountId: id } }),
    prisma.expense.deleteMany({ where: { accountId: id } }),
    prisma.masterMeterReading.deleteMany({ where: { accountId: id } }),
    prisma.reminder.deleteMany({ where: { tenant: { unit: { property: { accountId: id } } } } }),
    prisma.notice.deleteMany({ where: { accountId: id } }),
    prisma.tenant.deleteMany({ where: { unit: { property: { accountId: id } } } }),
    prisma.unit.deleteMany({ where: { property: { accountId: id } } }),
    prisma.property.deleteMany({ where: { accountId: id } }),
    prisma.billingRecord.deleteMany({ where: { accountId: id } }),
    prisma.user.deleteMany({ where: { accountId: id } }),
    prisma.reminderConfig.deleteMany({ where: { accountId: id } }),
    prisma.loginToken.deleteMany({ where: { accountId: id } }),
    prisma.onboardingProgress.deleteMany({ where: { accountId: id } }),
    prisma.account.delete({ where: { id } }),
    // Their custom plan, if they ever had one (it holds the admin's private note).
    prisma.plan.deleteMany({ where: { features: { path: ["custom", "accountId"], equals: id } } }),
  ]);

  return NextResponse.json({ success: true });
}
