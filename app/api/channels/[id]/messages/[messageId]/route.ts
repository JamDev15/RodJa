import { channelRoute } from "@/lib/channels-http";
import { deleteMessage } from "@/lib/channels";

export async function DELETE(_req: Request, ctx: RouteContext<"/api/channels/[id]/messages/[messageId]">) {
  const { id, messageId } = await ctx.params;
  return channelRoute((actor) => deleteMessage(actor, id, messageId));
}
