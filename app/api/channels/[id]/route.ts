import { channelRoute, jsonBody } from "@/lib/channels-http";
import { channelDetail, deleteChannel, messagesSince, updateChannel } from "@/lib/channels";
import { invalid } from "@/lib/collections/errors";
import { formFile, formValues, isMultipart } from "@/lib/operations/http";

/** The chat. With ?after=<ISO time>, only newer messages (for polling). */
export async function GET(req: Request, ctx: RouteContext<"/api/channels/[id]">) {
  const { id } = await ctx.params;
  const after = new URL(req.url).searchParams.get("after");
  return channelRoute(async (actor) => {
    if (after) {
      const at = new Date(after);
      if (Number.isNaN(at.getTime())) throw invalid("Bad time");
      return { messages: await messagesSince(actor, id, at) };
    }
    return channelDetail(actor, id);
  });
}

/** Edit name, description, photo, who can post, archive. Office only. */
export async function PATCH(req: Request, ctx: RouteContext<"/api/channels/[id]">) {
  const { id } = await ctx.params;
  return channelRoute(async (actor) => {
    if (isMultipart(req)) {
      const form = await formValues(req);
      const v = (k: string) => (form.has(k) ? form.get(k) : undefined);
      return updateChannel(actor, id, {
        name: v("name"), description: v("description"), tenantsCanPost: v("tenantsCanPost"), archived: v("archived"),
        removePhoto: v("removePhoto"), photo: formFile(form, "photo", false),
      });
    }
    return updateChannel(actor, id, await jsonBody(req));
  });
}

export async function DELETE(_req: Request, ctx: RouteContext<"/api/channels/[id]">) {
  const { id } = await ctx.params;
  return channelRoute((actor) => deleteChannel(actor, id));
}
