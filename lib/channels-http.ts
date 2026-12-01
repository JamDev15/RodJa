import { handle, jsonBody } from "@/lib/collections/http";
import type { Actor } from "@/lib/collections/actor";
import { requireChannelsOn } from "@/lib/channels";

/** handle(), plus the Channels feature switch. */
export function channelRoute<T>(fn: (actor: Actor) => Promise<T>, status = 200) {
  return handle(async (actor) => {
    await requireChannelsOn(actor);
    return fn(actor);
  }, status);
}

export { jsonBody };
