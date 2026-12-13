import { handle } from "@/lib/collections/http";
import { submitBaseline } from "@/lib/collections/baselines";

/** Caretaker (or office): a room's starting reading with a photo (multipart). */
export async function POST(req: Request) {
  return handle(async (actor) => {
    const form = await req.formData();
    const get = (k: string) => (typeof form.get(k) === "string" ? (form.get(k) as string) : "");
    const photo = form.get("photo");
    return submitBaseline(actor, { unitId: get("unitId"), value: get("value"), readingDate: get("readingDate"), readingTime: get("readingTime") || null, notes: get("notes") || null }, photo instanceof File ? photo : null);
  }, 201);
}
