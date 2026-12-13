import { invalid } from "@/lib/collections/errors";
import { handle, jsonBody, num, optStr, str } from "@/lib/collections/http";
import { approvePayment, recordBankCheck, rejectPayment, reversePayment } from "@/lib/collections/payments";
import { sendReceiptEmail } from "@/lib/collections/documents";

export async function POST(req: Request, ctx: RouteContext<"/api/collections/payments/[id]">) {
  const { id } = await ctx.params;
  return handle(async (actor) => {
    // Bank check with a deposit slip arrives as multipart form data.
    if ((req.headers.get("content-type") ?? "").includes("multipart/form-data")) {
      const form = await req.formData();
      const get = (k: string) => (typeof form.get(k) === "string" && form.get(k) ? (form.get(k) as string) : null);
      const slip = form.get("depositSlip");
      return recordBankCheck(actor, id, { status: (get("status") ?? "NOT_CHECKED") as never, bankPostedOn: get("bankPostedOn"), depositedOn: get("depositedOn"), note: get("note") }, slip instanceof File ? slip : null);
    }
    const body = await jsonBody(req);
    switch (body.action) {
      case "approve": {
        const corrected = body.correctedAmountCentavos == null || body.correctedAmountCentavos === "" ? undefined : num(body.correctedAmountCentavos);
        const result = await approvePayment(actor, id, { correctedAmountCentavos: corrected, note: optStr(body.note) ?? undefined });
        // Best effort, at most once: a failed email never undoes the approval.
        const receiptEmail = result.alreadyApproved ? null : await sendReceiptEmail(id).catch(() => ({ sent: false, reason: "Email failed" }));
        return { ...result, receiptEmail };
      }
      case "bank_check":
        return recordBankCheck(actor, id, { status: str(body.status) as never, bankPostedOn: optStr(body.bankPostedOn), depositedOn: optStr(body.depositedOn), note: optStr(body.note) });
      case "reject":
        return rejectPayment(actor, id, str(body.reason));
      case "reverse":
        return reversePayment(actor, id, str(body.reason));
      default:
        throw invalid("Unknown action");
    }
  });
}
