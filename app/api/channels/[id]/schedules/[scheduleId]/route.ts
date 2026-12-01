import { channelRoute, jsonBody } from "@/lib/channels-http";
import { deleteSchedule, updateSchedule } from "@/lib/channels";

/** Pause or resume: { active: boolean }. */
export async function PATCH(req: Request, ctx: RouteContext<"/api/channels/[id]/schedules/[scheduleId]">) {
  const { id, scheduleId } = await ctx.params;
  return channelRoute(async (actor) => updateSchedule(actor, id, scheduleId, await jsonBody(req)));
}

export async function DELETE(_req: Request, ctx: RouteContext<"/api/channels/[id]/schedules/[scheduleId]">) {
  const { id, scheduleId } = await ctx.params;
  return channelRoute((actor) => deleteSchedule(actor, id, scheduleId));
}
