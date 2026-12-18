// Payments tenants submit from the portal (proof of GCash / Maya / bank /
// cash). Every submission becomes its own record on the owner's Payments
// page: an earlier submitted or approved payment is never overwritten.

import { prisma } from "@/lib/prisma";
import { tenantPortalBilling } from "@/lib/tenant-bills";
import type { Payment } from "@prisma/client";
import { paymentLines, paymentRefs, type PayKind } from "@/lib/payment-bills";
import { invalid } from "@/lib/collections/errors";
import { sendEmail, emailLayout, escapeHtml, button, APP_URL } from "@/lib/email";
import { notifyOwner } from "@/lib/owner-notifications";
import { formatCurrency, getMonthLabel } from "@/lib/utils";

export async function recordTenantPayment(tenantId: string, input: { method: string; proofUrl: string | null; notes?: string | null; bills?: string[] | null }, now = new Date()) {
  const billing = await tenantPortalBilling(tenantId, now);
  if (!billing) return null;
  const { month, rentAmountToSubmit, dueDate } = billing;
  // The bills the tenant ticked ("<ledgerId>:<kind>"). Without a choice: every
  // bill not already in a waiting payment, or all of them if all are waiting.
  const all = billing.bills;
  const fresh = all.some((b) => b.items.some((i) => !i.waiting));
  const chosen = input.bills?.length ? new Set(input.bills) : null;
  const bills = all
    .map((b) => ({ ...b, items: b.items.filter((i) => (chosen ? chosen.has(`${b.ledgerId}:${i.kind}`) : !fresh || !i.waiting)) }))
    .filter((b) => b.items.length > 0);
  if (chosen && all.length > 0 && bills.length === 0) throw invalid("Those bills are no longer open. Refresh the page and choose again.");
  const of = (kind?: PayKind) => Math.round(bills.flatMap((b) => b.items).filter((i) => !kind || i.kind === kind).reduce((s, i) => s + i.amount, 0) * 100) / 100;
  if (bills.length === 0 && rentAmountToSubmit <= 0) throw invalid("There are no bills available to pay right now.");
  const fromBills = bills.length > 0
    ? {
        amount: of(),
        rentAmount: of("rent") || null,
        electricAmount: of("electric") || null,
        waterAmount: of("water") || null,
        ledgerIds: bills.map((b) => ({ ledgerId: b.ledgerId, kinds: [...new Set(b.items.map((i) => i.kind))] })),
      }
    : { amount: rentAmountToSubmit };
  const data = { status: "submitted", proofUrl: input.proofUrl, method: input.method, notes: input.notes || null, ...fromBills };

  // Fill in this month's unpaid placeholder (created by reminders) if there is one…
  const placeholder = await prisma.payment.findFirst({
    where: { tenantId, month, status: { in: ["pending", "late"] }, proofUrl: null },
    orderBy: { createdAt: "asc" },
  });
  if (placeholder) return prisma.payment.update({ where: { id: placeholder.id }, data });

  // …otherwise add a new payment, keeping earlier ones as they are.
  return prisma.payment.create({
    data: { tenantId, month, dueDate: bills[0]?.dueDate ?? dueDate, ...data },
  });
}

/** The tenant's recent payments, newest first, for their Pay page. */
export async function recentTenantPayments(tenantId: string, take = 12) {
  const rows = await prisma.payment.findMany({
    where: { tenantId },
    orderBy: { createdAt: "desc" },
    take,
    select: { id: true, month: true, amount: true, status: true, method: true, createdAt: true, rejectedReason: true, proofUrl: true, paidDate: true },
  });
  // Only what the tenant actually sent, not unpaid reminder placeholders.
  // A rejected payment goes back to "pending" with the owner's reason.
  return rows
    .filter((p) => p.proofUrl || p.paidDate || p.rejectedReason || !["pending", "late"].includes(p.status))
    .map((p) => ({
      id: p.id,
      month: p.month,
      amount: p.amount,
      method: p.method,
      createdAt: p.createdAt,
      rejectedReason: p.rejectedReason,
      status: p.status === "pending" && p.rejectedReason ? "rejected" : p.status,
    }));
}

export interface PaymentDecision {
  id: string;
  outcome: "approved" | "rejected";
  amount: number;
  month: string;
  at: Date;
  reason: string | null;
}

/**
 * The owner's latest decision on a payment the tenant sent (last 30 days),
 * for the portal home. Nothing once the tenant has sent a newer payment.
 */
export async function latestPaymentDecision(tenantId: string): Promise<PaymentDecision | null> {
  const since = new Date(Date.now() - 30 * 86400_000);
  const p = await prisma.payment.findFirst({
    where: {
      tenantId,
      updatedAt: { gte: since },
      OR: [{ status: "approved", paidDate: { gte: since } }, { status: "pending", rejectedReason: { not: null } }],
    },
    orderBy: { updatedAt: "desc" },
  });
  if (!p) return null;
  const newer = await prisma.payment.findFirst({ where: { tenantId, status: "submitted", updatedAt: { gt: p.updatedAt } }, select: { id: true } });
  if (newer) return null;
  return p.status === "approved"
    ? { id: p.id, outcome: "approved", amount: p.amount, month: p.month, at: p.paidDate ?? p.updatedAt, reason: null }
    : { id: p.id, outcome: "rejected", amount: p.amount, month: p.month, at: p.updatedAt, reason: p.rejectedReason };
}

/** Emails the tenant that the owner didn't accept their payment, with the reason. Never throws. */
export async function notifyTenantRejected(paymentId: string): Promise<void> {
  try {
    const p = await prisma.payment.findUnique({ where: { id: paymentId }, include: { tenant: { include: { unit: { include: { property: { include: { account: true } } } } } } } });
    if (!p?.tenant.email) return;
    const t = p.tenant;
    const account = t.unit.property.account;
    const amount = formatCurrency(p.amount);
    await sendEmail({
      to: t.email!,
      subject: `Your payment of ${amount} wasn't accepted`,
      log: { accountId: account.id, tenantId: t.id, recipientType: "tenant", recipientName: t.name, category: "system" },
      html: emailLayout(`<h2 style="margin:0 0 12px;color:#b91c1c">Payment not accepted</h2><p>Hi ${escapeHtml(t.name)},</p><p>${escapeHtml(account.name)} didn't accept your payment of <strong>${amount}</strong> for ${escapeHtml(getMonthLabel(p.month))}.</p>${p.rejectedReason ? `<p><strong>Reason:</strong> ${escapeHtml(p.rejectedReason)}</p>` : ""}<p>Please check and send your payment again from your tenant portal.</p>${button(`${APP_URL}/tenant/pay`, "Open tenant portal")}`),
    });
  } catch (err) {
    console.error("Tenant rejection email failed:", err);
  }
}

/**
 * Stores a tenant's proof of payment in private storage and returns the link
 * the owner opens it with (/api/files/<id>, which checks who's asking). PDFs
 * get "?pdf" so previews show a link instead of an image. Throws a readable
 * error when the file can't be stored, so the tenant can try again instead
 * of the payment arriving without its proof.
 */
export async function storeTenantProof(file: File, tenantId: string): Promise<string> {
  const { storeFile } = await import("@/lib/collections/files");
  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { unit: { select: { propertyId: true, property: { select: { accountId: true } } } } } });
  if (!tenant) throw new Error("Tenant not found");
  const accountId = tenant.unit.property.accountId;
  const stored = await storeFile({
    actor: { kind: "TENANT", id: tenantId, role: "TENANT", accountId, tenantId },
    accountId,
    propertyId: tenant.unit.propertyId,
    tenantId,
    purpose: "PAYMENT_PROOF",
    file,
  });
  return `/api/files/${stored.id}${stored.mimeType === "application/pdf" ? "?pdf" : ""}`;
}

const METHOD_LABEL: Record<string, string> = { gcash: "GCash", maya: "Maya", bank: "Bank transfer", cash: "Cash" };

/** Tells the owner a tenant just sent a payment for approval (email + push). Never throws. */
export async function notifyOwnerOfPayment(paymentId: string | undefined | null): Promise<void> {
  if (!paymentId) return;
  try {
    const p = await prisma.payment.findUnique({ where: { id: paymentId }, include: { tenant: { include: { unit: { include: { property: true } } } } } });
    if (!p) return;
    const t = p.tenant;
    const amount = formatCurrency(p.amount);
    const method = METHOD_LABEL[p.method ?? ""] ?? p.method ?? "";
    const where = `${t.unit.property.name} · Unit ${t.unit.unitNumber}`;
    await notifyOwner({
      accountId: t.unit.property.accountId,
      tenantId: t.id,
      subject: `${t.name} sent a payment of ${amount} – please review`,
      heading: "Payment waiting for approval",
      paragraphs: [
        `<strong>${escapeHtml(t.name)}</strong> (${escapeHtml(where)}) sent a payment of <strong>${amount}</strong> for ${escapeHtml(getMonthLabel(p.month))}${method ? ` via ${escapeHtml(method)}` : ""}.`,
        p.proofUrl ? "Their proof of payment is attached to it; open it to check before approving." : "No proof of payment was attached.",
        "Approving marks the bills paid and lets the tenant know; rejecting tells them why.",
      ],
      path: "/dashboard/payments?status=submitted",
      buttonLabel: "Review payment",
      pushTitle: "Payment waiting for approval",
      pushBody: `${t.name} sent ${amount}${method ? ` via ${method}` : ""}`,
    });
  } catch (err) {
    console.error("Owner payment notification failed:", err);
  }
}


/**
 * Owner approves or rejects some of the bills in a payment. The decided bills
 * become their own payment record; the rest stay waiting with the same proof,
 * so rent, electricity and water can each be decided on their own. With every
 * bill chosen (or none named) nothing is split. Returns null if someone else
 * changed the payment meanwhile.
 */
export async function splitPaymentForDecision(payment: Payment, kinds: PayKind[] | null): Promise<Payment | null> {
  const lines = paymentLines(payment);
  const chosen = kinds ? lines.filter((l) => kinds.includes(l.kind)) : lines;
  if (chosen.length === 0) throw invalid("Choose at least one bill");
  if (chosen.length === lines.length) return payment;
  if (payment.status !== "submitted") throw invalid("Only a payment waiting for approval can be decided bill by bill");
  const refs = paymentRefs(payment);
  const part = (ls: typeof lines) => {
    const of = (k: PayKind) => ls.find((l) => l.kind === k)?.amount ?? null;
    const has = new Set(ls.map((l) => l.kind));
    return {
      amount: Math.round(ls.reduce((s, l) => s + l.amount, 0) * 100) / 100,
      rentAmount: of("rent"), electricAmount: of("electric"), waterAmount: of("water"),
      ledgerIds: refs.map((r) => ({ ledgerId: r.ledgerId, kinds: r.kinds.filter((k) => has.has(k)) })).filter((r) => r.kinds.length > 0),
    };
  };
  return prisma.$transaction(async (tx) => {
    const claimed = await tx.payment.updateMany({ where: { id: payment.id, status: "submitted", updatedAt: payment.updatedAt }, data: part(chosen) });
    if (claimed.count === 0) return null;
    await tx.payment.create({
      data: {
        tenantId: payment.tenantId, month: payment.month, dueDate: payment.dueDate, status: "submitted",
        proofUrl: payment.proofUrl, method: payment.method, notes: payment.notes, createdAt: payment.createdAt,
        ...part(lines.filter((l) => !chosen.includes(l))),
      },
    });
    return tx.payment.findUniqueOrThrow({ where: { id: payment.id } });
  });
}
