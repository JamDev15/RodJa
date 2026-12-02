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
