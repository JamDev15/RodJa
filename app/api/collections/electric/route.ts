import { handle, jsonBody, str } from "@/lib/collections/http";
import { approveElectricCharges, rejectElectricCharge, submitElectricBill, voidElectricReading } from "@/lib/collections/electric";
import { invalid } from "@/lib/collections/errors";
import { saveMonthlyElectricReading } from "@/lib/collections/monthly-electric";

/**
 * Office actions on electricity sub-meter billing:
 * - approve: { propertyId, rate, ids? } approves pending charges at the typed rate
 * - reject:  { id, note }
 * - bill:    { propertyId, billAmount, billKwh, billingMonth, readingDate, sendEmail, rooms[] } monthly bill sheet
 * - room:    { unitId, billingMonth, previous, current, rate, destination, sendEmail } one room at a typed rate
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
      case "bill": {
        const destination = body.destination;
        if (destination !== undefined && destination !== "LEDGER" && destination !== "STATEMENT") throw invalid("Choose a billing destination");
        return submitElectricBill(actor, str(body.propertyId), {
          billAmount: body.billAmount,
          billKwh: body.billKwh,
          billingMonth: body.billingMonth,
          readingDate: body.readingDate,
          sendEmail: body.sendEmail,
          destination,
          rooms: Array.isArray(body.rooms)
            ? body.rooms.filter((r): r is Record<string, unknown> => !!r && typeof r === "object").map((r) => ({ unitId: str(r.unitId), oldValue: typeof r.oldValue === "string" ? r.oldValue : null, newValue: typeof r.newValue === "string" ? r.newValue : null, include: r.include !== false }))
            : [],
        });
      }
      case "room": {
        const destination = body.destination;
        if (destination !== undefined && destination !== "LEDGER" && destination !== "STATEMENT") throw invalid("Choose a billing destination");
        return saveMonthlyElectricReading(actor, {
          unitId: str(body.unitId),
          billingMonth: str(body.billingMonth),
          previous: str(body.previous),
          current: str(body.current),
          rate: str(body.rate),
          destination,
          sendEmail: body.sendEmail === true,
        });
      }
      case "void":
        return voidElectricReading(actor, str(body.readingId), str(body.reason));
      default:
        throw invalid("Unknown action");
    }
  });
}
