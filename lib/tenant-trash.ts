// Deleting a tenant moves them to the trash instead of erasing them: they
// disappear from the tenant list, can't log in, and stop getting reminders,
// but every bill, payment, contract and message is kept. Restoring brings
// them back exactly as they were.

import { prisma } from "@/lib/prisma";
import { requireAdmin, type Actor } from "@/lib/collections/actor";
import { conflict, notFound } from "@/lib/collections/errors";
import { syncUnitStatus } from "@/lib/units";

async function accountTenant(actor: Actor, tenantId: string) {
  const t = await prisma.tenant.findFirst({ where: { id: tenantId, unit: { property: { accountId: actor.accountId } } } });
  if (!t) throw notFound("Tenant not found");
  return t;
}

export async function deleteTenant(actor: Actor | null, tenantId: string) {
  requireAdmin(actor);
  const t = await accountTenant(actor, tenantId);
  if (t.deletedAt) throw conflict("This tenant is already deleted");
  await prisma.tenant.update({
    where: { id: t.id },
    data: { deletedAt: new Date(), deletedById: actor.id, deletedWasActive: t.isActive, isActive: false },
  });
  await syncUnitStatus(t.unitId);
  return { id: t.id, deleted: true };
}

export async function restoreTenant(actor: Actor | null, tenantId: string) {
  requireAdmin(actor);
  const t = await accountTenant(actor, tenantId);
  if (!t.deletedAt) throw conflict("This tenant isn't deleted");
  const unit = await prisma.unit.findUnique({ where: { id: t.unitId }, select: { removedAt: true, unitNumber: true } });
  if (unit?.removedAt) throw conflict(`Unit ${unit.unitNumber} was removed, so this tenant can't be restored into it`);
  if (t.deletedWasActive !== false) {
    const { tenantLimitMessage } = await import("@/lib/plans");
    const limit = await tenantLimitMessage(actor.accountId);
    if (limit) throw conflict(limit);
  }
  await prisma.tenant.update({
    where: { id: t.id },
    data: { deletedAt: null, deletedById: null, isActive: t.deletedWasActive ?? true, deletedWasActive: null },
  });
  await syncUnitStatus(t.unitId);
  return { id: t.id, restored: true };
}

/**
 * Deletes a tenant in the trash for good, with everything that belongs to
 * them: bills, payments, statements, receipts, contracts, invoices, repairs,
 * notices, household and messages. Only a final statement (PDF and Excel) is
 * kept. Can't be undone. Owner only.
 */
export async function purgeTenant(actor: Actor | null, tenantId: string) {
  requireAdmin(actor);
  if (actor.role !== "LANDLORD") throw conflict("Only the owner can delete a tenant permanently");
  const t = await accountTenant(actor, tenantId);
  if (!t.deletedAt) throw conflict("Delete the tenant first; only tenants in Deleted tenants can be removed permanently");
  return eraseTenant(t);
}

/** Owner: permanently delete every tenant in their Deleted tenants. */
export async function purgeAllDeleted(actor: Actor | null) {
  requireAdmin(actor);
  if (actor.role !== "LANDLORD") throw conflict("Only the owner can delete tenants permanently");
  const list = await prisma.tenant.findMany({ where: { deletedAt: { not: null }, unit: { property: { accountId: actor.accountId } } } });
  for (const t of list) await eraseTenant(t);
  return { deleted: list.length };
}

/** Platform admin: permanently delete deleted tenants across all accounts (or the ids given). */
export async function adminPurgeDeleted(ids?: string[]) {
  const list = await prisma.tenant.findMany({ where: { deletedAt: { not: null }, ...(ids ? { id: { in: ids } } : {}) } });
  for (const t of list) await eraseTenant(t);
  return { deleted: list.length };
}

/**
 * Erases one (already deleted) tenant and everything that belongs to them,
 * after saving their final statement of account (lib/tenant-archive.ts). If
 * the statement can't be saved, nothing is erased.
 */
async function eraseTenant(t: { id: string; name: string; unitId: string }) {
  const { saveFinalStatement } = await import("@/lib/tenant-archive");
  const saved = await saveFinalStatement(t.id);
  try {
    return await eraseRecords(t);
  } catch (err) {
    // Still there: don't leave a "deleted tenant" copy behind.
    const { deleteStoredFile } = await import("@/lib/collections/files");
    await Promise.all(saved.map((id) => deleteStoredFile(id).catch(() => undefined)));
    throw err;
  }
}

async function eraseRecords(t: { id: string; name: string; unitId: string }) {
  const charges = (await prisma.charge.findMany({ where: { tenantId: t.id }, select: { id: true } })).map((c) => c.id);
  await prisma.$transaction(async (tx) => {
    const db = tx as unknown as typeof prisma;
    // Collections records, children first.
    await db.paymentAllocation.deleteMany({ where: { OR: [{ chargeId: { in: charges } }, { payment: { tenantId: t.id } }] } });
    await db.chargeAdjustment.deleteMany({ where: { chargeId: { in: charges } } });
    await db.waterExcessProposal.updateMany({ where: { chargeId: { in: charges } }, data: { chargeId: null } });
    await db.electricCharge.updateMany({ where: { chargeId: { in: charges } }, data: { chargeId: null } });
    await db.charge.deleteMany({ where: { tenantId: t.id } });
    await db.rentPayment.deleteMany({ where: { tenantId: t.id } });
    await db.statement.deleteMany({ where: { tenantId: t.id } });
    await db.vecoReceipt.deleteMany({ where: { tenantId: t.id } });
    // Everything else that points at the tenant.
    await db.payment.deleteMany({ where: { tenantId: t.id } });
    await db.maintenanceRequest.deleteMany({ where: { tenantId: t.id } });
    await db.reminder.deleteMany({ where: { tenantId: t.id } });
    await db.notice.deleteMany({ where: { tenantId: t.id } });
    await db.occupant.deleteMany({ where: { tenantId: t.id } });
    await db.tenancyChecklist.deleteMany({ where: { tenantId: t.id } });
    await db.depositTransaction.deleteMany({ where: { tenantId: t.id } });
    await db.leaseTerm.deleteMany({ where: { tenantId: t.id } });
    await db.leaseDocument.deleteMany({ where: { tenantId: t.id } });
    await db.moveOut.deleteMany({ where: { tenantId: t.id } });
    await db.messageThread.deleteMany({ where: { tenantId: t.id } });
    // Bill tracker, contracts, invoices, chat memberships go with the tenant.
    await db.tenant.delete({ where: { id: t.id } });
  });
  await syncUnitStatus(t.unitId);
  return { id: t.id, name: t.name };
}
