import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { BillingError } from "@/lib/collections/errors";
import { tenantPortalBilling } from "@/lib/tenant-bills";
import { validateProofFile } from "@/lib/storage";

const ALLOWED_METHODS = ["gcash", "maya", "bank", "cash"];

export async function POST(req: Request) {
  const session = await auth();
  const tenantId = (session?.user as any)?.tenantId;
  if (!tenantId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const formData = await req.formData();
  const method = formData.get("method") as string;
  const file = formData.get("file") as File | null;

  const bills = formData.getAll("bill").filter((b): b is string => typeof b === "string").slice(0, 200);

  if (!method || !ALLOWED_METHODS.includes(method)) {
    return NextResponse.json({ error: "Invalid payment method" }, { status: 400 });
  }
  if (file && file.size > 0) {
    const validationError = validateProofFile(file);
    if (validationError) return NextResponse.json({ error: validationError }, { status: 400 });
  }

  const billing = await tenantPortalBilling(tenantId);
  if (!billing) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!billing.bills.length && billing.rentAmountToSubmit <= 0) {
    return NextResponse.json({ error: "There are no bills available to pay right now." }, { status: 400 });
  }

  const { recordTenantPayment, notifyOwnerOfPayment, storeTenantProof } = await import("@/lib/tenant-payments");
  let proofUrl: string | null = null;
  if (file && file.size > 0) {
    try {
      proofUrl = await storeTenantProof(file, tenantId);
    } catch (err) {
      console.error("Payment proof upload failed:", err);
      return NextResponse.json({ error: "We couldn't upload your proof of payment. Please try again." }, { status: 502 });
    }
  }
  try {
    const payment = await recordTenantPayment(tenantId, { method, proofUrl, bills });
    await notifyOwnerOfPayment(payment?.id);
    return NextResponse.json({ success: true, id: payment?.id });
  } catch (err) {
    if (err instanceof BillingError) return NextResponse.json({ error: err.message }, { status: err.status });
    throw err;
  }
}
