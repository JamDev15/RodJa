import { handle, jsonBody } from "@/lib/collections/http";
import { deleteSavedStatement } from "@/lib/tenant-archive";

/** Owner: delete a saved statement of a permanently deleted tenant. Body: { ids: string[] } (its PDF and Excel files). */
export async function DELETE(req: Request) {
  return handle(async (actor) => {
    const body = await jsonBody(req);
    return deleteSavedStatement(actor, Array.isArray(body.ids) ? body.ids.filter((x): x is string => typeof x === "string").slice(0, 10) : []);
  });
}
