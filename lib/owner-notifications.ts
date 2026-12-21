// Notices to the landlord when a tenant does something that needs them:
// a payment sent for approval, a repair reported. Each goes out as an email
// to the owner's login address and a push to their subscribed devices, and
// is logged in Message History. The same items also show as counts in the
// dashboard menu and on the Overview page. Never throws: a failed notice
// must not fail what the tenant just did.

import { prisma } from "@/lib/prisma";
import { sendEmail, emailLayout, escapeHtml, button, APP_URL } from "@/lib/email";
import { sendPushToAccount } from "@/lib/push";

export async function notifyOwner(opts: {
  accountId: string;
  tenantId: string | null;
  subject: string;
  heading: string;
  paragraphs: string[]; // already-escaped HTML
  path: string; // dashboard path to open, e.g. /dashboard/payments?status=submitted
  buttonLabel: string;
  pushTitle: string;
  pushBody: string;
}): Promise<void> {
  try {
    const account = await prisma.account.findUnique({ where: { id: opts.accountId }, select: { id: true, email: true, ownerName: true } });
    if (!account) return;
    const log = { accountId: account.id, tenantId: opts.tenantId, recipientType: "owner" as const, recipientName: account.ownerName, category: "system" as const };
    await Promise.all([
      sendEmail({
        to: account.email,
        subject: opts.subject,
        log,
        html: emailLayout(`<h2 style="margin:0 0 12px">${escapeHtml(opts.heading)}</h2><p>Hi ${escapeHtml(account.ownerName)},</p>${opts.paragraphs.map((p) => `<p>${p}</p>`).join("")}${button(`${APP_URL}${opts.path}`, opts.buttonLabel)}`),
      }),
      sendPushToAccount(account.id, { title: opts.pushTitle, body: opts.pushBody.slice(0, 180), url: opts.path }, log),
    ]);
  } catch (err) {
    console.error("Owner notification failed:", err);
  }
}

/** A tenant reported a repair from the portal. */
export async function notifyOwnerOfRepair(requestId: string): Promise<void> {
  try {
    const r = await prisma.maintenanceRequest.findUnique({
      where: { id: requestId },
      include: { tenant: { include: { unit: { include: { property: true } } } } },
    });
    if (!r?.tenant) return;
    const t = r.tenant;
    const where = `${t.unit.property.name} · Unit ${t.unit.unitNumber}`;
    const urgent = r.priority === "high" || r.priority === "urgent";
    await notifyOwner({
      accountId: t.unit.property.accountId,
      tenantId: t.id,
      subject: `${urgent ? "Urgent repair" : "New repair request"}: ${r.title} – ${t.name}`,
      heading: "New repair request",
      paragraphs: [
        `<strong>${escapeHtml(t.name)}</strong> (${escapeHtml(where)}) reported a problem${r.priority ? ` (priority: <strong>${escapeHtml(r.priority)}</strong>)` : ""}:`,
        `<strong>${escapeHtml(r.title)}</strong><br>${escapeHtml(r.description ?? "")}`,
      ],
      path: `/dashboard/operations/maintenance/${r.id}`,
      buttonLabel: "Open request",
      pushTitle: urgent ? "Urgent repair request" : "New repair request",
      pushBody: `${t.name} · ${r.title}`,
    });
  } catch (err) {
    console.error("Repair notification failed:", err);
  }
}

/** A tenant sent a payment proof on Statements & billing. Never throws. */
export async function notifyOwnerOfStatementPayment(paymentId: string): Promise<void> {
  try {
    const p = await prisma.rentPayment.findUnique({ where: { id: paymentId }, include: { tenant: { include: { unit: { include: { property: true } } } } } });
    if (!p) return;
    const t = p.tenant;
    const amount = `₱${(p.amountCentavos / 100).toLocaleString("en-PH", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
    const where = `${t.unit.property.name} · Unit ${t.unit.unitNumber}`;
    const credited = p.status === "APPROVED";
    await notifyOwner({
      accountId: p.accountId,
      tenantId: t.id,
      subject: credited ? `${t.name} paid ${amount} – credited, bank check pending` : `${t.name} sent a payment of ${amount} – please review`,
      heading: credited ? "Payment credited — check the bank" : "Payment waiting for approval",
      paragraphs: [
        `<strong>${escapeHtml(t.name)}</strong> (${escapeHtml(where)}) sent a payment of <strong>${amount}</strong>${p.method ? ` via ${escapeHtml(p.method)}` : ""}.`,
        credited
          ? "It was credited to their balance automatically. Confirm it in the bank and record the bank check on their Collections page."
          : p.proofFileId ? "Their proof of payment is attached to it; open it to check before approving." : "No proof of payment was attached.",
        ...(!credited && p.reviewFlag ? [`Held for review: ${escapeHtml(p.reviewFlag)}`] : []),
      ],
      path: "/dashboard/collections",
      buttonLabel: credited ? "Open payment" : "Review payment",
      pushTitle: credited ? "Payment credited" : "Payment waiting for approval",
      pushBody: `${t.name} sent ${amount}`,
    });
  } catch (err) {
    console.error("Statement payment notification failed:", err);
  }
}

/** Counts shown as menu badges and on the Overview page. */
export async function ownerAttention(accountId: string): Promise<{ payments: number; repairs: number; statementPayments: number }> {
  const [payments, statementPayments, repairs] = await Promise.all([
    prisma.payment.count({ where: { status: "submitted", tenant: { deletedAt: null, unit: { property: { accountId } } } } }),
    // Statements & billing payment proofs waiting for review count too.
    prisma.rentPayment.count({ where: { accountId, status: "PENDING", tenant: { deletedAt: null } } }),
    prisma.maintenanceRequest.count({
      where: { status: { in: ["SUBMITTED", "open"] }, OR: [{ accountId }, { accountId: null, tenant: { unit: { property: { accountId } } } }] },
    }),
  ]);
  return { payments: payments + statementPayments, repairs, statementPayments };
}
