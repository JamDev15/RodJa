import { invalid } from "@/lib/collections/errors";
import { handle, jsonBody } from "@/lib/collections/http";
import { checkPettyCashLow, disburse, recordCount, topUp } from "@/lib/finance/pettycash";
import { formFile, formObject, isMultipart } from "@/lib/operations/http";

/** Spend (multipart, with receipt), top up or record a count (JSON). */
export async function POST(req: Request) {
  return handle(async (actor) => {
    if (isMultipart(req)) {
      const form = await req.formData();
      const row = await disburse(actor, formObject(form), formFile(form, "file", false));
      await checkPettyCashLow(row.transaction.propertyId);
      return row;
    }
    const { action, ...body } = await jsonBody(req);
    if (action === "top_up") {
      const row = await topUp(actor, body);
      await checkPettyCashLow(row.propertyId);
      return row;
    }
    if (action === "count") {
      const row = await recordCount(actor, body);
      if (row && typeof row === "object" && "propertyId" in row) await checkPettyCashLow(String((row as { propertyId: string }).propertyId));
      return row;
    }
    throw invalid("Unknown action");
  }, 201);
}
