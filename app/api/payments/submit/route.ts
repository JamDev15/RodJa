import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { validateProofFile } from "@/lib/storage";

const ALLOWED_METHODS = ["gcash", "maya", "bank", "cash"];

export async function POST(req: Request) {
  const session = await auth();
  const tenantId = (session?.user as any)?.tenantId;
  if (!tenantId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const formData = await req.formData();
  const method = formData.get("method") as string;
  const notes = (formData.get("notes") as string) || "";
  const file = formData.get("proof") as File | null;

  if (!method || !ALLOWED_METHODS.includes(method)) {
    return NextResponse.json({ error: "Invalid payment method" }, { status: 400 });
  }
  if (notes.length > 2000) {
    return NextResponse.json({ error: "Notes too long" }, { status: 400 });
  }

  let proofUrl: string | null = null;
  if (file && file.size > 0) {
    const validationError = validateProofFile(file);
    if (validationError) return NextResponse.json({ error: validationError }, { status: 400 });
    const { storeTenantProof } = await import("@/lib/tenant-payments");
    try {
      proofUrl = await storeTenantProof(file, tenantId);
    } catch (err) {
      console.error("Payment proof upload failed:", err);
      return NextResponse.json({ error: "We couldn't upload your proof of payment. Please try again." }, { status: 502 });
    }
  }

  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { id: true } });
  if (!tenant) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const { recordTenantPayment, notifyOwnerOfPayment } = await import("@/lib/tenant-payments");
  const payment = await recordTenantPayment(tenantId, { method, proofUrl, notes });
  await notifyOwnerOfPayment(payment?.id);
  return NextResponse.json({ success: true, id: payment?.id });
}
