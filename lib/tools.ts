// The free tools on /tools: page copy, and the sums they do (tested in tests/public).

export const TOOLS = [
  {
    slug: "rent-receipt-generator", name: "Rent receipt generator", short: "Fill in the payment, then print or save a clean receipt as PDF.",
    title: "Free rent receipt generator (Philippines)", description: "Make a rent receipt in a minute. Fill in the tenant, amount and month, then print it or save it as PDF. Free, no sign-up.",
    notes: ["This is an acknowledgement receipt between you and your tenant. It doesn't replace a BIR-registered invoice if your rental business has to issue one.", "Nothing you type is saved or sent anywhere. It stays in your browser."],
  },
  {
    slug: "submeter-electric-bill-calculator", name: "Submeter bill calculator", short: "Turn submeter readings into a fair electric or water bill for each room.",
    title: "Submeter electric bill calculator for landlords", description: "Work out each room's kuryente or tubig from submeter readings. Enter the main bill or your own rate and see every room's share.",
    notes: ["When you enter the main bill, the rate is the total bill divided by its total usage, so taxes and fixed charges are shared by usage.", "Submeters rarely add up exactly to the main meter. Hallway lights, pumps and small losses make up the difference."],
  },
  {
    slug: "prorated-rent-calculator", name: "Prorated rent calculator", short: "Find the rent for a tenant who moves in or out mid-month.",
    title: "Prorated rent calculator", description: "Tenant moving in or out mid-month? Work out the exact rent for the days they stay, using the real number of days in that month.",
    notes: ["This divides the monthly rent by the actual days in that month. Some contracts always use 30 days, so check yours first."],
  },
  {
    slug: "move-in-cost-calculator", name: "Move-in cost calculator", short: "Add up advance, deposit and fees before you quote a new tenant.",
    title: "Move-in cost calculator: advance and deposit", description: "Add up the advance rent, security deposit and other fees a new tenant pays, and check them against the Rent Control Act limits.",
    notes: ["For units covered by the Rent Control Act (RA 9653), a landlord can't ask for more than one month advance and two months deposit. Coverage depends on the monthly rent, so check the current rules with DHSUD.", "This is general information, not legal advice."],
  },
] as const;
export type ToolSlug = (typeof TOOLS)[number]["slug"];

const money = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Rate per kWh or cubic meter from the main bill; null when it can't be worked out. */
export const unitRate = (totalBill: number, totalUsage: number) => (totalBill > 0 && totalUsage > 0 ? totalBill / totalUsage : null);

/** One room's usage and share; null while the readings are incomplete or go backwards. */
export function submeterShare(previous: number, current: number, rate: number | null) {
  if (rate === null || !(rate > 0) || !(previous >= 0) || !(current >= previous)) return null;
  const usage = Math.round((current - previous) * 1000) / 1000;
  return { usage, amount: money(usage * rate) };
}

/** Rent for part of a month, counting both the first and last day. Dates are YYYY-MM-DD in the same month. */
export function proratedRent(monthlyRent: number, from: string, to: string) {
  const [fy, fm, fd] = from.split("-").map(Number);
  const [ty, tm, td] = to.split("-").map(Number);
  if (!(monthlyRent > 0) || !fd || !td || fy !== ty || fm !== tm || td < fd) return null;
  const daysInMonth = new Date(Date.UTC(fy, fm, 0)).getUTCDate();
  const days = td - fd + 1;
  return { days, daysInMonth, amount: money((monthlyRent * days) / daysInMonth) };
}

export function moveInCost(rent: number, advanceMonths: number, depositMonths: number, other: number) {
  const advance = money(rent * advanceMonths);
  const deposit = money(rent * depositMonths);
  return { advance, deposit, other: money(other), total: money(advance + deposit + other) };
}
