import { channelRoute, jsonBody } from "@/lib/channels-http";
import { createRoomChannels } from "@/lib/channels";

/** One channel per room of a property: { propertyId, includeEmpty? }. Office only. */
export async function POST(req: Request) {
  return channelRoute(async (actor) => {
    const body = await jsonBody(req);
    return createRoomChannels(actor, body.propertyId, { includeEmpty: body.includeEmpty });
  }, 201);
}
