import { handle, jsonBody, optStr } from "@/lib/collections/http";
import { decideBaseline } from "@/lib/collections/baselines";

/** Office approves or rejects a room's starting reading (or a correction). */
export async function POST(req: Request, ctx: RouteContext<"/api/collections/baselines/[id]">) {
  const { id } = await ctx.params;
  return handle(async (actor) => {
    const body = await jsonBody(req);
    return decideBaseline(actor, id, body.decision === "APPROVE" ? "APPROVE" : "REJECT", optStr(body.note));
  });
}
