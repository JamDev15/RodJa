import { handle } from "@/lib/collections/http";
import { parsePesos } from "@/lib/collections/money";
import { submitTenantPayment } from "@/lib/collections/payments";
import { notifyOwnerOfStatementPayment } from "@/lib/owner-notifications";
import { sendReceiptEmail } from "@/lib/collections/documents";

/** Tenant: submit proof of a full or partial payment (multipart form). */
export async function POST(req: Request) {
  return handle(async (actor) => {
    const form = await req.formData();
    const get = (k: string) => (typeof form.get(k) === "string" ? (form.get(k) as string) : "");
    const proof = form.get("proof");
    const result = await submitTenantPayment(
      actor,
      {
        amountCentavos: parsePesos(get("amount")) ?? NaN,
        method: get("method") as never,
        paidOn: get("paidOn"),
        referenceNumber: get("referenceNumber") || null,
        notes: get("notes") || null,
        clientRequestId: get("clientRequestId") || null,
      },
      proof instanceof File ? proof : null,
    );
    // Tell the landlord (email + phone), same as the monthly Pay page.
    if (!result.duplicate) {
      await notifyOwnerOfStatementPayment(result.payment.id);
      // Credited automatically (advanced billing): the tenant gets their receipt now, as with an office approval.
      if (result.payment.status === "APPROVED") await sendReceiptEmail(result.payment.id).catch(() => null);
    }
    return result;
  }, 201);
}
