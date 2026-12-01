import { prisma } from "@/lib/prisma";

export interface ChannelTenantOption {
  id: string;
  name: string;
  room: string;
  propertyName: string;
  hasEmail: boolean;
}

/** Current tenants of the account, for the "who's in this channel" picker. */
export async function channelTenantOptions(accountId: string, includeIds: string[] = []): Promise<ChannelTenantOption[]> {
  const tenants = await prisma.tenant.findMany({
    where: { unit: { property: { accountId } }, OR: [{ isActive: true }, ...(includeIds.length ? [{ id: { in: includeIds } }] : [])] },
    select: { id: true, name: true, email: true, unit: { select: { unitNumber: true, property: { select: { name: true } } } } },
    orderBy: [{ unit: { property: { name: "asc" } } }, { unit: { unitNumber: "asc" } }, { name: "asc" }],
  });
  return tenants.map((t) => ({ id: t.id, name: t.name, room: t.unit.unitNumber, propertyName: t.unit.property.name, hasEmail: !!t.email }));
}
