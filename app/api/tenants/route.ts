import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import bcrypt from "bcryptjs";
import { tenantCreateSchema, formatZodError } from "@/lib/validations";
import { triggerOwnerWorkflows } from "@/lib/owner-workflows";
import { sendTenantLoginEmail, type LoginEmailResult } from "@/lib/tenant-welcome";
import { tenantLimitMessage } from "@/lib/plans";

export async function POST(req: Request) {
  const session = await auth();
  const accountId = (session?.user as any)?.accountId;
  if (!accountId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ message: "Invalid request body" }, { status: 400 });
  }
  const parsed = tenantCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ message: formatZodError(parsed.error) }, { status: 400 });
  }
  const { unitId, name, email, phone, moveInDate, dueDay, depositAmount, portalPin, emergencyContact, notes } = parsed.data;

  // Verify unit belongs to this account
  const unit = await prisma.unit.findFirst({ where: { id: unitId, removedAt: null, property: { accountId } } });
  if (!unit) return NextResponse.json({ message: "Unit not found" }, { status: 404 });

  // Basic plan: up to 50 tenants.
  const limit = await tenantLimitMessage(accountId);
  if (limit) return NextResponse.json({ message: limit, upgrade: true }, { status: 403 });

  // Check phone uniqueness
  const existing = await prisma.tenant.findUnique({ where: { phone } });
  if (existing) {
    const message = existing.deletedAt
      ? "This phone number belongs to a deleted tenant. Restore them from Tenants › Deleted tenants, or use a different number."
      : "Phone number already registered";
    return NextResponse.json({ message }, { status: 400 });
  }

  const hashedPin = await bcrypt.hash(portalPin, 10);
  const tenant = await prisma.tenant.create({
    data: {
      unitId,
      name,
      email: email || null,
      phone,
      moveInDate,
      dueDay: dueDay ?? undefined,
      depositAmount: depositAmount ?? null,
      portalPin: hashedPin,
      emergencyContact: emergencyContact || null,
      notes: notes || null,
    },
  });

  // Mark unit as occupied
  await prisma.unit.update({ where: { id: unitId }, data: { status: "occupied" } });

  // Start any "When a tenant is added" workflows (e.g. a welcome sequence).
  await triggerOwnerWorkflows(accountId, tenant.id, "tenant_added");

  // Welcome email with the portal login, unless the owner unticked it.
  let loginEmail: LoginEmailResult | "skipped" = "skipped";
  if (body?.sendLoginEmail !== false) loginEmail = await sendTenantLoginEmail(tenant.id, portalPin, "welcome");

  const { portalPin: _pin, ...safe } = tenant;
  return NextResponse.json({ ...safe, loginEmail }, { status: 201 });
}
