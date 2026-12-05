import { handle, jsonBody, str } from "@/lib/collections/http";
import { invalid } from "@/lib/collections/errors";
import { saveMonthlyWaterReading } from "@/lib/collections/monthly-water";

export async function POST(req: Request) {
  return handle(async (actor) => {
    const body = await jsonBody(req);
    const destination = body.destination ?? "TRACKER";
    if (destination !== "TRACKER" && destination !== "STATEMENT") throw invalid("Choose a billing destination");
    return saveMonthlyWaterReading(actor, {
      unitId: str(body.unitId),
      billingMonth: str(body.billingMonth),
      previous: str(body.previous),
      current: str(body.current),
      rate: str(body.rate),
      destination,
    });
  });
}
