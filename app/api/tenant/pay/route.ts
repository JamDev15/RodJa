import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { uploadPaymentProof, validateProofFile } from "@/lib/storage";
import { getCurrentMonth } from "@/lib/utils";

const ALLOWED_METHODS = ["gcash", "maya", "bank", "cash"];

export async function POST(req: Request) {
  const session = await auth();
  const tenantId = (session?.user as any)?.tenantId;
  if (!tenantId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const formData = await req.formData();
  const method = formData.get("method") as string;
  const file = formData.get("file") as File | null;

  if (!method || !ALLOWED_METHODS.includes(method)) {
    return NextResponse.json({ error: "Invalid payment method" }, { status: 400 });
  }
  if (file && file.size > 0) {
    const validationError = validateProofFile(file);
    if (validationError) return NextResponse.json({ error: validationError }, { status: 400 });
  }

  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { id: true } });
  if (!tenant) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const proofUrl = file && file.size > 0 ? await uploadPaymentProof(file, tenantId, getCurrentMonth()) : null;
  const { recordTenantPayment } = await import("@/lib/tenant-payments");
  const payment = await recordTenantPayment(tenantId, { method, proofUrl });
  return NextResponse.json({ success: true, id: payment?.id });
}
