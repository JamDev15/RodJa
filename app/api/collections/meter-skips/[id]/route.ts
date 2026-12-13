import { handle } from "@/lib/collections/http";
import { resolveSkip } from "@/lib/collections/baselines";

/** Office marks a skipped meter as handled. */
export async function POST(_req: Request, ctx: RouteContext<"/api/collections/meter-skips/[id]">) {
  const { id } = await ctx.params;
  return handle((actor) => resolveSkip(actor, id));
}
