// Announcements to one property's tenants, shown on their Notices page and
// optionally emailed. Uses the existing Notice model (tenantId null +
// propertyId), so notices created elsewhere keep working as before.

import { prisma } from "@/lib/prisma";
import { adminProperty, requireAdmin, type Actor } from "@/lib/collections/actor";
import { APP_URL, button, emailLayout, escapeHtml, sendEmail, textToHtml } from "@/lib/email";
import { audit, inTransaction } from "@/lib/collections/db";
import { notFound } from "@/lib/collections/errors";
import { requireText } from "./common";
import { copyToHousehold } from "@/lib/household";
import type { LogContext } from "@/lib/message-log";

const TYPES = ["general", "urgent", "maintenance", "payment"] as const;

export async function postAnnouncement(actor: Actor, input: { propertyId?: unknown; title?: unknown; content?: unknown; type?: unknown; email?: unknown }) {
  const property = await adminProperty(actor, String(input.propertyId ?? ""));
  const title = requireText(input.title, "Title", 120);
  const content = requireText(input.content, "Announcement", 4000);
  const type = (TYPES as readonly unknown[]).includes(input.type) ? (input.type as string) : "general";
  const notice = await inTransaction(async (tx) => {
    const n = await tx.notice.create({ data: { accountId: property.accountId, propertyId: property.id, tenantId: null, title, content, type, createdBy: actor.id } });
    await audit(tx, actor, { entityType: "Notice", entityId: n.id, action: "announcement_posted", propertyId: property.id, details: { title, email: input.email === true } });
    return n;
  });
  let emailed = 0;
  if (input.email === true) {
    const tenants = await prisma.tenant.findMany({ where: { isActive: true, unit: { propertyId: property.id } }, select: { id: true, name: true, email: true } });
    const mail = (to: string, name: string, log: LogContext) =>
      sendEmail({
        to,
        subject: `${property.name}: ${title}`,
        html: emailLayout(`<p>Hi ${escapeHtml(name)},</p><p><strong>${escapeHtml(title)}</strong></p>${textToHtml(content)}${button(`${APP_URL}/tenant/notices`, "Open the tenant portal")}`, `${property.name} · Sent through TenantHub`),
        log,
      });
    for (const t of tenants) {
      const log: LogContext = { accountId: property.accountId, tenantId: t.id, recipientType: "tenant", recipientName: t.name, category: "system" };
      if (t.email && (await mail(t.email, t.name, log))) emailed++;
      // Household members with their own login and email copies on.
      emailed += await copyToHousehold(t.id, log, { email: (to, l) => mail(to, String(l.recipientName ?? "").replace(/ \(household\)$/, ""), l) });
    }
  }
  return { notice, emailed };
}

export async function deleteAnnouncement(actor: Actor, noticeId: string) {
  requireAdmin(actor);
  const n = await prisma.notice.findFirst({ where: { id: noticeId, accountId: actor.accountId, tenantId: null, propertyId: { not: null } } });
  if (!n) throw notFound("Announcement not found");
  return inTransaction(async (tx) => {
    await tx.notice.delete({ where: { id: n.id } });
    await audit(tx, actor, { entityType: "Notice", entityId: n.id, action: "announcement_removed", propertyId: n.propertyId, details: { title: n.title } });
  });
}

export async function listAnnouncements(actor: Actor, propertyId: string) {
  requireAdmin(actor);
  return prisma.notice.findMany({ where: { accountId: actor.accountId, propertyId, tenantId: null }, orderBy: { createdAt: "desc" }, take: 50 });
}

/** Notices a tenant sees: their own, account-wide ones, and their property's announcements. */
export function tenantNoticeWhere(accountId: string, tenantId: string, propertyId: string | null) {
  return {
    OR: [{ tenantId }, { accountId, tenantId: null, propertyId: null }, ...(propertyId ? [{ accountId, tenantId: null, propertyId }] : [])],
  };
}
