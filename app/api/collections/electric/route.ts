import { handle, jsonBody, str } from "@/lib/collections/http";
import { approveElectricCharges, rejectElectricCharge, voidElectricReading } from "@/lib/collections/electric";
import { invalid } from "@/lib/collections/errors";

/**
 * Office actions on electricity sub-meter billing:
 * - approve: { propertyId, rate, ids? } approves pending charges at the typed rate
 * - reject:  { id, note }
 * - void:    { readingId, reason } voids the latest mistaken reading
 */
export async function POST(req: Request) {
  return handle(async (actor) => {
    const body = await jsonBody(req);
    switch (body.action) {
      case "approve":
        return approveElectricCharges(actor, str(body.propertyId), body.rate, Array.isArray(body.ids) ? body.ids.filter((x): x is string => typeof x === "string") : undefined);
      case "reject":
        return rejectElectricCharge(actor, str(body.id), str(body.note));
      case "void":
        return voidElectricReading(actor, str(body.readingId), str(body.reason));
      default:
        throw invalid("Unknown action");
    }
  });
}
