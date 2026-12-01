import { handle, jsonBody } from "@/lib/collections/http";
import { formFile, formValues, isMultipart } from "@/lib/operations/http";
import { deletePaymentMethod, movePaymentMethod, updatePaymentMethod } from "@/lib/payment-methods";

/** Edit (multipart, may include a new qr), or JSON { active } / { move: "up" | "down" }. Office only. */
export async function PATCH(req: Request, ctx: RouteContext<"/api/payment-methods/[id]">) {
  const { id } = await ctx.params;
  return handle(async (actor) => {
    if (isMultipart(req)) {
      const form = await formValues(req);
      const v = (k: string) => (form.has(k) ? form.get(k) : undefined);
      return updatePaymentMethod(actor, id, {
        type: v("type"), bankName: v("bankName"), accountName: v("accountName"), accountNumber: v("accountNumber"),
        instructions: v("instructions"), active: v("active"), removeQr: v("removeQr"), qr: formFile(form, "qr", false),
      });
    }
    const body = await jsonBody(req);
    if (body.move === "up" || body.move === "down") return movePaymentMethod(actor, id, body.move);
    return updatePaymentMethod(actor, id, { active: body.active });
  });
}

export async function DELETE(_req: Request, ctx: RouteContext<"/api/payment-methods/[id]">) {
  const { id } = await ctx.params;
  return handle((actor) => deletePaymentMethod(actor, id));
}
