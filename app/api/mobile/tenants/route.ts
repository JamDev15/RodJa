import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { currentAccountId } from "@/lib/owner-auth";

/** Active tenants for the Android app, by property and room. */
export async function GET() {
  const accountId = await currentAccountId();
  if (!accountId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const tenants = await prisma.tenant.findMany({
    where: { isActive: true, deletedAt: null, unit: { property: { accountId } } },
    select: {
      id: true, name: true, phone: true, email: true, dueDay: true, moveInDate: true,
      unit: { select: { unitNumber: true, rentAmount: true, property: { select: { name: true } } } },
    },
    orderBy: [{ unit: { property: { name: "asc" } } }, { unit: { unitNumber: "asc" } }],
  });

  return NextResponse.json(
    tenants.map((t) => ({
      id: t.id, name: t.name, phone: t.phone, email: t.email, dueDay: t.dueDay, moveInDate: t.moveInDate,
      room: t.unit.unitNumber, rent: t.unit.rentAmount, property: t.unit.property.name,
    })),
  );
}
