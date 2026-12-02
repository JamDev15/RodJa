// TenantHub's plans, in one place for the website, sign-up, billing and
// emails. Safe to import from client components (no database access).

export const BASIC = { name: "Basic", price: 1500, maxTenants: 50 } as const;
export const PRO = { name: "Pro", price: 3500, maxTenants: -1 } as const; // -1 = no limit (51 and up)
export const TRIAL_DAYS = 3;

/** "₱1,500" */
export const peso = (n: number) => `₱${n.toLocaleString("en-PH")}`;

/** The plan that fits this many tenants. */
export function planForTenants(count: number) {
  return count > BASIC.maxTenants ? PRO : BASIC;
}
