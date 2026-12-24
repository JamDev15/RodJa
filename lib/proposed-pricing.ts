// Pricing under review. Shown only in Admin › Plans so it can be compared with
// what is on sale. Sign-up, billing and the website never read this file: the
// live plans are in lib/pricing.ts and the Plan table.

export interface ProposedPlan {
  tenants: string;
  /** Smallest tenant count in this tier. */
  from: number;
  /** Pesos a month. */
  price: number;
  /** Texts included each month. */
  texts: number;
}

export const PROPOSED_PLANS: readonly ProposedPlan[] = [
  { tenants: "Up to 20", from: 1, price: 499, texts: 100 },
  { tenants: "21 to 50", from: 21, price: 999, texts: 250 },
  { tenants: "51 to 100", from: 51, price: 1500, texts: 500 },
  { tenants: "101 and up", from: 101, price: 3500, texts: 1000 },
];

export const PROPOSED_TRIAL_DAYS = 30;

export const PROPOSED_CUSTOM = [
  { part: "Monthly", price: "From ₱5,000", covers: "Everything in the ₱3,500 plan, upkeep of the custom setup, priority support and a larger text allowance" },
  { part: "Small setup", price: "₱5,000 to ₱10,000, once", covers: "Importing tenants, their own bill format, simple billing rules" },
  { part: "New feature", price: "From ₱15,000, once", covers: "Custom reports, special workflows, connections to other systems" },
] as const;
