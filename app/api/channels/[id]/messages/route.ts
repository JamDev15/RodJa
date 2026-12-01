import { channelRoute } from "@/lib/channels-http";
import { postMessage } from "@/lib/channels";
import { formFile, formValues } from "@/lib/operations/http";

/** Post (multipart: body, optional file; office only: sendAt, emailMembers). */
export async function POST(req: Request, ctx: RouteContext<"/api/channels/[id]/messages">) {
  const { id } = await ctx.params;
  return channelRoute(async (actor) => {
    const form = await formValues(req);
    return postMessage(actor, id, {
      body: form.get("body"),
      file: formFile(form, "file", false),
      sendAt: form.get("sendAt"),
      emailMembers: form.get("emailMembers"),
    });
  }, 201);
}
