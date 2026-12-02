import { handle } from "@/lib/collections/http";
import { restoreTenant } from "@/lib/tenant-trash";

/** Bring a deleted tenant back from the trash. Owner/staff only. */
export async function POST(_req: Request, ctx: RouteContext<"/api/tenants/[id]/restore">) {
  const { id } = await ctx.params;
  return handle((actor) => restoreTenant(actor, id));
}
