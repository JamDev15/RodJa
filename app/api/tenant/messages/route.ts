import { handle } from "@/lib/collections/http";
import { listThreads, startThread } from "@/lib/operations/messages";
import { formFile, formValues } from "@/lib/operations/http";

/** Start a conversation (multipart: subject, body, optional file). */
export async function POST(req: Request) {
  return handle(async (actor) => {
    const form = await formValues(req);
    return startThread(actor, { subject: form.get("subject"), body: form.get("body"), file: formFile(form, "file", false) });
  }, 201);
}

/** The tenant's conversations with the office, newest first (used by the Android app). */
export async function GET() {
  return handle((actor) => listThreads(actor));
}
