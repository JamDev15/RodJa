import { handle, jsonBody, optStr, str } from "@/lib/collections/http";
import { addMeterReading } from "@/lib/collections/meters";
import { addElectricReading } from "@/lib/collections/electric";

/** Caretaker or admin: record a water (default) or electricity sub-meter reading. */
export async function POST(req: Request) {
  return handle(async (actor) => {
    const body = await jsonBody(req);
    if (body.utility === "ELECTRICITY") {
      const { reading } = await addElectricReading(actor, {
        unitId: str(body.unitId),
        readingDate: str(body.readingDate),
        value: str(body.value),
        isMeterReset: body.isMeterReset === true,
        notes: optStr(body.notes),
      });
      // Caretakers get back only what they entered: no rates or amounts.
      return { id: reading.id, readingDate: str(body.readingDate), value: reading.value.toString(), usage: reading.usage?.toString() ?? null, overAllowance: false, flagged: false };
    }
    const { reading, proposalId } = await addMeterReading(actor, {
      unitId: str(body.unitId),
      readingDate: str(body.readingDate),
      value: str(body.value),
      isMeterReset: body.isMeterReset === true,
      notes: optStr(body.notes),
    });
    // Caretakers get back only what they entered — no billing figures.
    return { id: reading.id, readingDate: str(body.readingDate), value: reading.value.toString(), usage: reading.usage?.toString() ?? null, overAllowance: reading.overAllowance, flagged: !!proposalId || reading.overAllowance };
  }, 201);
}
