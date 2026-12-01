import { channelRoute, jsonBody } from "@/lib/channels-http";
import { createSchedule } from "@/lib/channels";

/** New automatic update: { body, frequency: WEEKLY|MONTHLY, dayOfWeek|dayOfMonth, hour, emailMembers }. Office only. */
export async function POST(req: Request, ctx: RouteContext<"/api/channels/[id]/schedules">) {
  const { id } = await ctx.params;
  return channelRoute(async (actor) => createSchedule(actor, id, await jsonBody(req)), 201);
}
