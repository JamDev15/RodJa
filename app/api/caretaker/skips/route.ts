import { handle, jsonBody, str } from "@/lib/collections/http";
import { skipMeter } from "@/lib/collections/baselines";

/** Caretaker: this room's meter couldn't be read this month (flagged for the office). */
export async function POST(req: Request) {
  return handle(async (actor) => {
    const body = await jsonBody(req);
    return skipMeter(actor, { unitId: str(body.unitId), billingMonth: str(body.billingMonth), reason: str(body.reason) });
  }, 201);
}
