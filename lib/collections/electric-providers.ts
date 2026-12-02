// Electricity providers owners can pick on Collections › Electric bill.
// "Other" lets them type any provider not listed. Client-safe.

export const ELECTRIC_PROVIDERS = [
  { name: "VECO", full: "Visayan Electric (Cebu)" },
  { name: "DANECO", full: "Davao del Norte Electric Cooperative" },
  { name: "NORDECO", full: "Northern Davao Electric Cooperative" },
  { name: "Davao Light", full: "Davao Light and Power" },
  { name: "MERALCO", full: "Manila Electric Company" },
  { name: "MECO", full: "Mactan Electric (Lapu-Lapu)" },
  { name: "CEBECO", full: "Cebu Electric Cooperative" },
  { name: "CEPALCO", full: "Cagayan Electric Power and Light" },
] as const;

export const OTHER_PROVIDER = "__other";

export function isListedProvider(name: string): boolean {
  return ELECTRIC_PROVIDERS.some((p) => p.name.toLowerCase() === name.trim().toLowerCase());
}

/** How electricity is paid: collect from tenants (split the main bill), or tenants pay their own bill. */
export type ElectricMethod = "COLLECT" | "OWN_BILL";
