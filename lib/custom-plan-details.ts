// A custom plan is a Plan row that belongs to one account: its own price and
// tenant limit, never on sale (isActive is false). Because it is a normal plan
// row, the billing job charges it like any other. The extra details sit in the
// row's features JSON under "custom". Safe to import from client components.

export interface CustomBillItem {
  /** One-time setup fee included in this bill, in pesos. */
  setupFee: number;
  /** The monthly part of the same bill. */
  monthly: number;
}

export interface CustomDetails {
  accountId: string;
  /** Agreed texts a month. A record only: the app doesn't cap texts by plan. */
  monthlyTexts: number | null;
  /** For the platform admin only. Never show this to the landlord. */
  note: string | null;
  /** The plan to go back to when the custom plan ends. */
  previousPlanId: string;
  /** Bills that include a setup fee, by billing record id. */
  bills: Record<string, CustomBillItem>;
}

export const CUSTOM_PLAN_NAME = "Custom";

export function customDetails(plan: { features: unknown } | null | undefined): CustomDetails | null {
  const f = plan?.features;
  if (!f || typeof f !== "object" || Array.isArray(f)) return null;
  const c = (f as Record<string, unknown>).custom;
  if (!c || typeof c !== "object" || typeof (c as CustomDetails).accountId !== "string") return null;
  return { ...(c as CustomDetails), bills: (c as CustomDetails).bills ?? {} };
}

/** The setup fee inside a bill, or null once the amount no longer matches (e.g. settled by "Grant access"). */
export function setupFeeOn(plan: { features: unknown } | null | undefined, bill: { id: string; amount: number }): CustomBillItem | null {
  const item = customDetails(plan)?.bills[bill.id];
  return item && Math.abs(item.monthly + item.setupFee - bill.amount) < 0.005 ? item : null;
}
