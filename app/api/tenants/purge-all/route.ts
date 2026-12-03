import { handle } from "@/lib/collections/http";
import { invalid } from "@/lib/collections/errors";
import { purgeAllDeleted } from "@/lib/tenant-trash";

export const maxDuration = 60;

/** Owner: permanently delete everyone in Deleted tenants (body: { confirm: "DELETE" }). */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { confirm?: unknown };
  return handle(async (actor) => {
    if (body.confirm !== "DELETE") throw invalid('Type DELETE to confirm');
    return purgeAllDeleted(actor);
  });
}
