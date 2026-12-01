import { handle } from "@/lib/collections/http";
import { formFile, formValues } from "@/lib/operations/http";
import { createPaymentMethod, paymentMethodsFor } from "@/lib/payment-methods";
import { requireAdmin } from "@/lib/collections/actor";

export async function GET() {
  return handle(async (actor) => {
    requireAdmin(actor);
    return paymentMethodsFor(actor.accountId, { includeInactive: true });
  });
}

/** Add a way to pay (multipart: type, bankName, accountName, accountNumber, instructions, optional qr image). Office only. */
export async function POST(req: Request) {
  return handle(async (actor) => {
    const form = await formValues(req);
    return createPaymentMethod(actor, {
      type: form.get("type"),
      bankName: form.get("bankName"),
      accountName: form.get("accountName"),
      accountNumber: form.get("accountNumber"),
      instructions: form.get("instructions"),
      qr: formFile(form, "qr", false),
    });
  }, 201);
}
