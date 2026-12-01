import { handle, jsonBody } from "@/lib/collections/http";
import { invalid } from "@/lib/collections/errors";
import { disablePortalAccess, setPortalAccess, setReminderPrefs } from "@/lib/household";
import { moveOutOccupant } from "@/lib/operations/occupants";

/**
 * A household member's portal login and reminders. Office only.
 *  { action: "portal_on", phone, email, pin, notifyEmail, notifySms, sendLogin }
 *  { action: "portal_off" }
 *  { action: "prefs", email, notifyEmail, notifySms }
 *  { action: "moved_out", movedOutOn }
 */
export async function PATCH(req: Request, ctx: RouteContext<"/api/household/[occupantId]">) {
  const { occupantId } = await ctx.params;
  return handle(async (actor) => {
    const body = await jsonBody(req);
    switch (body.action) {
      case "portal_on":
        return setPortalAccess(actor, occupantId, body);
      case "portal_off":
        return disablePortalAccess(actor, occupantId);
      case "prefs":
        return setReminderPrefs(actor, occupantId, body);
      case "moved_out": {
        const res = await moveOutOccupant(actor, occupantId, body.movedOutOn);
        await disablePortalAccess(actor, occupantId);
        return res;
      }
      default:
        throw invalid("Unknown action");
    }
  });
}
