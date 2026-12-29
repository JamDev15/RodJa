import { forbidden } from "@/lib/collections/errors";
import { statementBillingVisibility } from "@/lib/statement-billing-visibility";
import { handle, jsonBody, str } from "@/lib/collections/http";
import { applyRecommendedAdvancedRules } from "@/lib/collections/profile";

/** Apply the recommended advanced billing rules to one property. */
export async function POST(req: Request) {
  return handle(async (actor) => {
    const body = await jsonBody(req);
    if (!(await statementBillingVisibility(actor.accountId)).visible) throw forbidden("Statement billing is not available for this account");
    return applyRecommendedAdvancedRules(actor, str(body.propertyId));
  });
}
