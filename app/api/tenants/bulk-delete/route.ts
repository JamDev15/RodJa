import { handle } from "@/lib/collections/http";
import { invalid } from "@/lib/collections/errors";
import { deleteTenant } from "@/lib/tenant-trash";

/**
 * Moves several tenants to Deleted tenants at once (body: { ids: string[] }).
 * Same as deleting each one: owner/staff of the account only, records kept,
 * restorable. Tenants already deleted or not in this account are skipped.
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { ids?: unknown };
  return handle(async (actor) => {
    const ids = Array.isArray(body.ids) ? [...new Set(body.ids.filter((x): x is string => typeof x === "string"))] : [];
    if (ids.length === 0) throw invalid("Select at least one tenant");
    if (ids.length > 200) throw invalid("Too many tenants at once");
    let deleted = 0;
    const skipped: string[] = [];
    for (const id of ids) {
      try {
        await deleteTenant(actor, id);
        deleted++;
      } catch (err) {
        const status = (err as { status?: number }).status;
        if (status === 401 || status === 403) throw err; // not allowed at all
        skipped.push(id);
      }
    }
    return { deleted, skipped };
  });
}
