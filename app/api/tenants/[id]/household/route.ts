import { handle, jsonBody } from "@/lib/collections/http";
import { addOccupant } from "@/lib/operations/occupants";
import { setReminderPrefs } from "@/lib/household";

/**
 * Add a household member to a tenancy: { name, relationship, phone, email }.
 * Office only. Turning on their portal login is a separate step
 * (PATCH /api/household/[id] { action: "portal_on" }).
 */
export async function POST(req: Request, ctx: RouteContext<"/api/tenants/[id]/household">) {
  const { id } = await ctx.params;
  return handle(async (actor) => {
    const body = await jsonBody(req);
    const occ = await addOccupant(actor, id, { name: body.name, relationship: body.relationship, phone: body.phone });
    if (typeof body.email === "string" && body.email.trim()) await setReminderPrefs(actor, occ.id, { email: body.email });
    return { id: occ.id };
  }, 201);
}
