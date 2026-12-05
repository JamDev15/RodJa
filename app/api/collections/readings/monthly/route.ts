import { handle, jsonBody, str } from "@/lib/collections/http";
import { saveMonthlyWaterReading } from "@/lib/collections/monthly-water";

export async function POST(req: Request) {
  return handle(async (actor) => {
    const body = await jsonBody(req);
    return saveMonthlyWaterReading(actor, {
      unitId: str(body.unitId),
      billingMonth: str(body.billingMonth),
      previous: str(body.previous),
      current: str(body.current),
      rate: str(body.rate),
    });
  });
}
