import { channelRoute, jsonBody } from "@/lib/channels-http";
import { setMembers } from "@/lib/channels";

/** Replace the member list: { tenantIds: string[] }. Office only. */
export async function PUT(req: Request, ctx: RouteContext<"/api/channels/[id]/members">) {
  const { id } = await ctx.params;
  return channelRoute(async (actor) => setMembers(actor, id, (await jsonBody(req)).tenantIds));
}
