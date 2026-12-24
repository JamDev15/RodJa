// TenantHub's plans, in one place for the website, sign-up, billing and
// emails. Safe to import from client components (no database access).
//
// Every plan has every feature; they differ only in how many tenants fit.
// The ids are the Plan rows' ids (created on first use, see lib/plans.ts).

export interface StandardPlan {
  id: string;
  name: string;
  /** Pesos a month. */
  price: number;
  /** -1 = no limit. */
  maxTenants: number;
  /** Who it's for, e.g. "21 to 50 tenants". */
  who: string;
}

export const PLANS: readonly StandardPlan[] = [
  { id: "plan_starter_499", name: "Starter", price: 499, maxTenants: 20, who: "Up to 20 tenants" },
  { id: "plan_growth_999", name: "Growth", price: 999, maxTenants: 50, who: "21 to 50 tenants" },
  { id: "plan_plus_1500", name: "Plus", price: 1500, maxTenants: 100, who: "51 to 100 tenants" },
  { id: "plan_business_3500", name: "Business", price: 3500, maxTenants: -1, who: "101 tenants and up" },
];
/** Where every sign-up starts. */
export const STARTER = PLANS[0];
export const CUSTOM_FROM = 5000;
export const TRIAL_DAYS = 3;

/** "₱1,500" */
export const peso = (n: number) => `₱${n.toLocaleString("en-PH")}`;

/** The plan that fits this many tenants. */
export function planForTenants(count: number): StandardPlan {
  return PLANS.find((p) => p.maxTenants < 0 || count <= p.maxTenants) ?? PLANS[PLANS.length - 1];
}
export const isStandardPlan = (id: string) => PLANS.some((p) => p.id === id);
