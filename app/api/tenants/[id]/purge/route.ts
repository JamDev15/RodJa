import { handle } from "@/lib/collections/http";
import { invalid } from "@/lib/collections/errors";
import { prisma } from "@/lib/prisma";
import { purgeTenant } from "@/lib/tenant-trash";

export const maxDuration = 60;

/** Owner: permanently delete a tenant that's already in Deleted tenants (type their name to confirm). */
export async function POST(req: Request, ctx: RouteContext<"/api/tenants/[id]/purge">) {
  const { id } = await ctx.params;
  const body = (await req.json().catch(() => ({}))) as { confirmName?: unknown };
  return handle(async (actor) => {
    const t = await prisma.tenant.findFirst({ where: { id, unit: { property: { accountId: actor.accountId } } }, select: { name: true } });
    const typed = typeof body.confirmName === "string" ? body.confirmName.trim().toLowerCase() : "";
    if (t && typed !== t.name.trim().toLowerCase()) throw invalid("Type the tenant's name exactly to confirm");
    return purgeTenant(actor, id);
  });
}
