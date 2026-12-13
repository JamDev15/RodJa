import { handle } from "@/lib/collections/http";
import { submitMasterBaseline } from "@/lib/collections/baselines";

/** Caretaker (or office): the building main meter's starting reading with a photo (multipart). */
export async function POST(req: Request) {
  return handle(async (actor) => {
    const form = await req.formData();
    const get = (k: string) => (typeof form.get(k) === "string" ? (form.get(k) as string) : "");
    const photo = form.get("photo");
    return submitMasterBaseline(actor, { propertyId: get("propertyId"), utility: get("utility") || "WATER", meterLabel: get("meterLabel") || null, value: get("value"), readingDate: get("readingDate"), notes: get("notes") || null }, photo instanceof File ? photo : null);
  }, 201);
}
