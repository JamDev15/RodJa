import { handle, jsonBody, str } from "@/lib/collections/http";
import { applyRecommendedAdvancedRules } from "@/lib/collections/profile";

/** Apply the recommended advanced billing rules to one property. */
export async function POST(req: Request) {
  return handle(async (actor) => {
    const body = await jsonBody(req);
    return applyRecommendedAdvancedRules(actor, str(body.propertyId));
  });
}
