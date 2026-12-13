// Daily work for properties on the advanced billing rules (called from the
// collections sweep, which runs at 00:00 UTC = 8:00 AM Philippine time).
// Every step is idempotent: a rerun or an overlapping run sends nothing twice.
//
//  1. Release drafts whose distribution date (D-7) has come, approved or not.
//     The statement records whether it was approved first or released on
//     schedule without approval.
//  2. Tell the office (owner and staff) which drafts are waiting for approval.
//  3. Tenant reminders: friendly (D-3), due date (D0), overdue (D+6), each
//     at most once per statement and only while an amount is still asked for.

import type { BillingProfile } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { APP_URL, button, emailLayout, escapeHtml, sendEmail } from "@/lib/email";
import { systemActor } from "./actor";
import { reminderDue, type ReminderKind } from "./advanced-rules";
import type { AdvancedRules } from "./advanced";
import { addDays, formatDateOnly, fromDbDate, toDbDate } from "./calendar";
import { loadTenantLedger } from "./ledger";
import { formatCentavos } from "./money";
import { publishStatement } from "./statements";

export interface AdvancedDailySummary {
  released: number;
  approvalNotices: number;
  reminders: number;
}

export async function runAdvancedDaily(profile: BillingProfile & { property: { name: string } }, rules: AdvancedRules, today: string): Promise<AdvancedDailySummary> {
  const out: AdvancedDailySummary = { released: 0, approvalNotices: 0, reminders: 0 };
  if (!rules.on || !profile.enabled) return out;
  const actor = systemActor(profile.accountId);

  if (rules.autoReleaseDrafts) {
    const due = await prisma.statement.findMany({ where: { propertyId: profile.propertyId, status: "DRAFT", distributeOn: { lte: toDbDate(today) } }, select: { id: true }, take: 500 });
    for (const d of due) {
      const r = await publishStatement(actor, d.id, { mode: "AUTO" });
      if (!r.alreadyPublished) out.released++;
    }
  }

  if (rules.notifyDraftsAwaiting && (await sendApprovalDigest(profile, today))) out.approvalNotices++;

  if (rules.friendlyReminderDaysBefore != null || rules.dueDateReminder || rules.overdueReminderDaysAfter != null) {
    out.reminders += await sendTenantReminders(profile, rules, today);
  }
  return out;
}

/** Owner + staff logins (not caretakers). */
async function officeRecipients(accountId: string): Promise<{ email: string; name: string }[]> {
  const [account, staff] = await Promise.all([
    prisma.account.findUnique({ where: { id: accountId }, select: { email: true, ownerName: true } }),
    prisma.user.findMany({ where: { accountId, role: "STAFF" }, select: { email: true, name: true } }),
  ]);
  const all = [...(account ? [{ email: account.email, name: account.ownerName }] : []), ...staff];
  const seen = new Set<string>();
  return all.filter((r) => r.email && !seen.has(r.email.toLowerCase()) && seen.add(r.email.toLowerCase()));
}

/** One email per morning listing drafts that nobody has approved yet. */
async function sendApprovalDigest(profile: BillingProfile & { property: { name: string } }, today: string): Promise<boolean> {
  const waiting = await prisma.statement.findMany({
    where: { propertyId: profile.propertyId, status: "DRAFT", approvedAt: null },
    include: { tenant: { select: { name: true } }, charges: { select: { amountCentavos: true } } },
    orderBy: [{ cycleDate: "asc" }],
    take: 100,
  });
  if (waiting.length === 0) return false;
  const already = await prisma.billingAuditLog.findFirst({ where: { propertyId: profile.propertyId, entityType: "BillingProfile", action: "approval_digest_sent", entityId: `${profile.id}:${today}` } });
  if (already) return false;
  await prisma.billingAuditLog.create({ data: { accountId: profile.accountId, propertyId: profile.propertyId, entityType: "BillingProfile", entityId: `${profile.id}:${today}`, action: "approval_digest_sent", actorId: "system", actorRole: "SYSTEM", details: { count: waiting.length } } });

  const rows = waiting
    .map((s) => `<tr><td style="padding:3px 0">${escapeHtml(s.tenant.name)}</td><td style="padding:3px 0">${formatDateOnly(fromDbDate(s.cycleDate))}</td><td style="padding:3px 0">releases ${formatDateOnly(fromDbDate(s.distributeOn))}</td><td style="padding:3px 0;text-align:right">${formatCentavos(s.charges.reduce((t, c) => t + c.amountCentavos, 0))}</td></tr>`)
    .join("");
  const html = emailLayout(`
    <p>${waiting.length} statement${waiting.length === 1 ? " is" : "s are"} waiting for approval at <strong>${escapeHtml(profile.property.name)}</strong>.</p>
    <table style="width:100%;border-collapse:collapse;font-size:13px">${rows}</table>
    <p style="margin-top:12px">Statements are released to tenants on their release date even if they haven't been approved; the statement records that it was released without approval.</p>
    ${button(`${APP_URL}/dashboard/collections/statements?propertyId=${profile.propertyId}&status=DRAFT`, "Review statements")}
  `);
  for (const r of await officeRecipients(profile.accountId)) {
    await sendEmail({ to: r.email, subject: `${waiting.length} statement${waiting.length === 1 ? "" : "s"} to approve — ${profile.property.name}`, html, log: { accountId: profile.accountId, recipientType: "owner", recipientName: r.name, category: "reminder" } });
  }
  return true;
}

const SUBJECT: Record<ReminderKind, (due: string) => string> = {
  FRIENDLY: (due) => `Friendly reminder: your rent is due ${due}`,
  DUE: () => "Your payment is due today",
  OVERDUE: (due) => `Your payment due ${due} is now overdue`,
};

/**
 * Amount still asked for: approved payments are already credited by the
 * ledger, and payments under review are left out so they aren't demanded twice.
 * OVERDUE counts only charges due on or before the statement's due date.
 */
async function amountAsked(tenantId: string, kind: ReminderKind, dueDate: string): Promise<number> {
  const [ledger, pending] = await Promise.all([
    loadTenantLedger(prisma, tenantId, dueDate),
    prisma.rentPayment.aggregate({ where: { tenantId, status: "PENDING" }, _sum: { amountCentavos: true } }),
  ]);
  const base = kind === "OVERDUE" ? ledger.charges.filter((c) => c.dueDate <= dueDate).reduce((s, c) => s + c.outstandingCentavos, 0) : ledger.netBalanceCentavos;
  return Math.max(0, base - (pending._sum.amountCentavos ?? 0));
}

async function sendTenantReminders(profile: BillingProfile & { property: { name: string } }, rules: AdvancedRules, today: string): Promise<number> {
  const back = (rules.overdueReminderDaysAfter ?? 0) + 4;
  const ahead = (rules.friendlyReminderDaysBefore ?? 0) + 1;
  const statements = await prisma.statement.findMany({
    where: { propertyId: profile.propertyId, status: "PUBLISHED", dueDate: { gte: toDbDate(addDays(today, -back)), lte: toDbDate(addDays(today, ahead)) } },
    include: { tenant: { select: { id: true, name: true, email: true, isActive: true, unit: { select: { unitNumber: true } } } } },
    take: 500,
  });
  let sent = 0;
  for (const st of statements) {
    const due = fromDbDate(st.dueDate);
    const kind = reminderDue(rules, due, today);
    if (!kind || !st.tenant.email) continue;
    // Only the latest statement of a tenant reminds about the balance.
    const newer = await prisma.statement.count({ where: { tenantId: st.tenantId, status: "PUBLISHED", dueDate: { gt: st.dueDate, lte: toDbDate(addDays(today, ahead)) } } });
    if (newer > 0) continue;
    const asked = await amountAsked(st.tenantId, kind, due);
    if (asked <= 0) continue;
    const claim = await prisma.statementReminderLog.createMany({ data: [{ statementId: st.id, kind }], skipDuplicates: true });
    if (claim.count === 0) continue;
    const dueLabel = formatDateOnly(due);
    const lead =
      kind === "FRIENDLY"
        ? `This is a friendly reminder that <strong>${formatCentavos(asked)}</strong> is due on <strong>${dueLabel}</strong>.`
        : kind === "DUE"
          ? `Your payment of <strong>${formatCentavos(asked)}</strong> is due today, ${dueLabel}.`
          : `We haven't received <strong>${formatCentavos(asked)}</strong> that was due on ${dueLabel}. If you've already paid, please upload your proof of payment screenshot so the office can match it.`;
    const ok = await sendEmail({
      to: st.tenant.email,
      subject: `${SUBJECT[kind](dueLabel)} — ${profile.property.name}`,
      html: emailLayout(`
        <p>Hi ${escapeHtml(st.tenant.name)},</p>
        <p>${lead}</p>
        <p>Statement ${escapeHtml(st.number ?? "")} · Room ${escapeHtml(st.tenant.unit.unitNumber)}.</p>
        ${button(`${APP_URL}/tenant/billing`, "View and pay")}
      `, `${profile.property.name} · Sent through TenantHub`),
      log: { accountId: profile.accountId, tenantId: st.tenantId, recipientType: "tenant", recipientName: st.tenant.name, category: "reminder" },
    });
    if (ok) sent++;
    else await prisma.statementReminderLog.deleteMany({ where: { statementId: st.id, kind } }); // retry tomorrow
  }
  return sent;
}
