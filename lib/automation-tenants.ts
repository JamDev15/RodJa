import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

/**
 * Keeps only tenant ids that belong to this account (so an automation can't
 * target someone else's tenants). Undefined = leave as is, null = everyone.
 */
export async function ownTenantIds(accountId: string, ids: string[] | null | undefined): Promise<Prisma.InputJsonValue | typeof Prisma.DbNull | undefined> {
  if (ids === undefined) return undefined;
  if (ids === null) return Prisma.DbNull;
  const found = await prisma.tenant.findMany({ where: { id: { in: [...new Set(ids)] }, unit: { property: { accountId } } }, select: { id: true } });
  return found.map((t) => t.id);
}

/** Does this automation apply to this tenant? */
export function appliesTo(tenantIds: unknown, tenantId: string): boolean {
  return !Array.isArray(tenantIds) || tenantIds.includes(tenantId);
}
