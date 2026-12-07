import { getMonthLabel } from "@/lib/utils";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { formatZodError } from "@/lib/validations";
import { billingPeriodLabel, issueDocument, receiptItemsFromPayment } from "@/lib/invoices";

const paymentActionSchema = z.object({
  action: z.enum(["approve", "reject"]),
  rejectedReason: z.string().trim().max(1000).optional().nullable(),
});

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  const accountId = (session?.user as any)?.accountId;
  if (!accountId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: unknown;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Invalid body" }, { status: 400 }); }

  const parsed = paymentActionSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: formatZodError(parsed.error) }, { status: 400 });
  const { action, rejectedReason } = parsed.data;

  const payment = await prisma.payment.findFirst({
    where: { id, tenant: { unit: { property: { accountId } } } },
    include: { tenant: { include: { unit: { include: { property: { include: { account: true } } } } } } },
  });
  if (!payment) return NextResponse.json({ error: "Not found" }, { status: 404 });

  // Only change it if nobody else did in the meantime (two staff approving at
  // once, or approve vs reject): the second click gets a clear message instead
  // of a second receipt, a second email or bills settled twice.
  if (action === "approve" && payment.status === "approved") return NextResponse.json({ error: "This payment is already approved." }, { status: 409 });
  const changed = await prisma.payment.updateMany({
    where: { id, status: payment.status, updatedAt: payment.updatedAt },
    data: {
      status: action === "approve" ? "approved" : "pending",
      paidDate: action === "approve" ? new Date() : null,
      rejectedReason: action === "reject" ? rejectedReason || "No reason given" : null,
    },
  });
  if (changed.count === 0) {
    return NextResponse.json({ error: "Someone else just updated this payment. Refresh the page to see it." }, { status: 409 });
  }
  const updated = await prisma.payment.findUniqueOrThrow({ where: { id } });

  // The tracker months this payment was for are now paid.
  if (action === "approve" && payment.status !== "approved") {
    const { settleLedgers } = await import("@/lib/tenant-bills");
    await settleLedgers(payment.tenantId, payment.ledgerIds).catch((err) => console.error("[payments] could not mark bills paid", err));
  }

  // Approving a payment emails the tenant a receipt (unless the owner turned that off).
  const account = payment.tenant.unit.property.account;
  if (action === "approve" && payment.status !== "approved" && account.autoSendReceipts) {
    try {
      await issueDocument({
        account,
        tenant: payment.tenant,
        type: "receipt",
        items: receiptItemsFromPayment(updated, billingPeriodLabel(account, payment.tenant, updated.month)),
        month: updated.month,
        paymentId: updated.id,
      });
    } catch (err) {
      console.error("Receipt on approval failed:", err);
    }
  }
  // Tell the tenant: rejected → email with the reason; approved without an
  // automatic receipt → a short "approved" email. Both also show on their portal home.
  if (action === "reject") {
    const { notifyTenantRejected } = await import("@/lib/tenant-payments");
    await notifyTenantRejected(updated.id);
  } else if (payment.status !== "approved" && !account.autoSendReceipts && payment.tenant.email) {
    const { sendPaymentApproved } = await import("@/lib/email");
    await sendPaymentApproved(payment.tenant.email, payment.tenant.name, updated.amount, getMonthLabel(updated.month), {
      accountId: account.id, tenantId: payment.tenantId, recipientType: "tenant", recipientName: payment.tenant.name, category: "receipt",
    }).catch((err) => console.error("Approval email failed:", err));
  }
  return NextResponse.json(updated);
}
