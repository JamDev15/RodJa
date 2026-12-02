// Rooms (units): keeping "occupied / vacant" in step with their tenants, and
// removing a room without losing its history.

import { prisma } from "@/lib/prisma";

type Db = Pick<typeof prisma, "tenant" | "unit">;

/** Sets a room to occupied if it has a current tenant, else vacant. */
export async function syncUnitStatus(unitId: string, db: Db = prisma): Promise<void> {
  const current = await db.tenant.count({ where: { unitId, isActive: true, deletedAt: null } });
  const status = current > 0 ? "occupied" : "vacant";
  await db.unit.updateMany({ where: { id: unitId, NOT: { status } }, data: { status } });
}

export type RemoveUnitResult =
  | { ok: true; removed: "deleted" | "archived" }
  | { ok: false; status: 404 | 409; error: string };

/**
 * Removes a room. A room that never had a tenant is deleted outright. A room
 * with past or deleted tenants is hidden instead, so their bills, payments
 * and contracts stay in reports and history. A room with a current tenant
 * can't be removed until they move out.
 */
export async function removeUnit(accountId: string, unitId: string): Promise<RemoveUnitResult> {
  const unit = await prisma.unit.findFirst({ where: { id: unitId, removedAt: null, property: { accountId } } });
  if (!unit) return { ok: false, status: 404, error: "Unit not found" };
  const current = await prisma.tenant.count({ where: { unitId, isActive: true, deletedAt: null } });
  if (current > 0) return { ok: false, status: 409, error: `Unit ${unit.unitNumber} has a tenant. Move them out first, then remove the unit.` };
  const history = await prisma.tenant.count({ where: { unitId } });
  if (history === 0) {
    await prisma.unit.delete({ where: { id: unitId } });
    return { ok: true, removed: "deleted" };
  }
  await prisma.unit.update({ where: { id: unitId }, data: { removedAt: new Date(), status: "vacant" } });
  return { ok: true, removed: "archived" };
}
