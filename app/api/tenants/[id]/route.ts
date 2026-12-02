import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { tenantUpdateSchema, formatZodError } from "@/lib/validations";
import { sendTenantLoginEmail, type LoginEmailResult } from "@/lib/tenant-welcome";
import { applyTenantUpdate, PhoneTakenError } from "@/lib/tenants";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  const accountId = (session?.user as any)?.accountId;
  if (!accountId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const tenant = await prisma.tenant.findFirst({
    where: { id, unit: { property: { accountId } } },
    include: { unit: { include: { property: true } } },
  });
  if (!tenant) return NextResponse.json({ error: "Not found" }, { status: 404 });
  // Never send the PIN hash to the client — it's a one-way hash and has no
  // legitimate use in the browser; exposing it also invites offline
  // brute-forcing of what's usually a short numeric PIN.
  const { portalPin: _portalPin, ...tenantWithoutPin } = tenant;
  return NextResponse.json(tenantWithoutPin);
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  const accountId = (session?.user as any)?.accountId;
  if (!accountId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const tenant = await prisma.tenant.findFirst({ where: { id, unit: { property: { accountId } } } });
  if (!tenant) return NextResponse.json({ error: "Not found" }, { status: 404 });

  let body: any;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Invalid body" }, { status: 400 }); }

  const parsed = tenantUpdateSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: formatZodError(parsed.error) }, { status: 400 });

  // Making a past tenant active again counts toward the Basic plan's 50.
  if (parsed.data.isActive === true && !tenant.isActive) {
    const { tenantLimitMessage } = await import("@/lib/plans");
    const limit = await tenantLimitMessage(accountId);
    if (limit) return NextResponse.json({ error: limit, upgrade: true }, { status: 403 });
  }

  let updated;
  try {
    updated = await applyTenantUpdate(id, tenant.phone, parsed.data);
  } catch (err) {
    if (err instanceof PhoneTakenError) return NextResponse.json({ error: err.message }, { status: 400 });
    throw err;
  }
  if (parsed.data.isActive !== undefined && parsed.data.isActive !== tenant.isActive) {
    const { syncUnitStatus } = await import("@/lib/units");
    await syncUnitStatus(tenant.unitId);
  }

  // New PIN set: email it to the tenant unless the owner unticked it.
  let loginEmail: LoginEmailResult | "skipped" = "skipped";
  if (parsed.data.portalPin && body?.sendLoginEmail !== false) {
    loginEmail = await sendTenantLoginEmail(id, parsed.data.portalPin, "pin_reset");
  }
  const { portalPin: _pin, ...safe } = updated as any;
  return NextResponse.json({ ...safe, loginEmail });
}

/** Move a tenant to the trash (restorable; nothing is erased). Owner/staff only. */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { handle } = await import("@/lib/collections/http");
  const { deleteTenant } = await import("@/lib/tenant-trash");
  return handle((actor) => deleteTenant(actor, id));
}
