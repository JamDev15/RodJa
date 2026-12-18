// Which bills a tenant's payment is for, so rent, electricity, water and
// other charges can each be approved or rejected on their own. No database
// access here: shared by the portal, the owner's review and the reminders.

import type { Payment, Tenant } from "@prisma/client";
import { daysBetween } from "@/lib/due-dates";

export type PayKind = "rent" | "electric" | "water" | "other";
export const PAY_KINDS: PayKind[] = ["rent", "electric", "water", "other"];
export const PAY_KIND_LABEL: Record<PayKind, string> = { rent: "Rent", electric: "Electricity", water: "Water", other: "Other charges" };

/** One tracker month a payment covers. `kinds` null = whatever the payment's own amounts say (older payments). */
export interface BillRef { ledgerId: string; kinds: PayKind[] | null }

type Amounts = Pick<Payment, "amount" | "rentAmount" | "electricAmount" | "waterAmount">;
const round = (n: number) => Math.round(n * 100) / 100;

/** Payment.ledgerIds: plain ids (older payments) or { ledgerId, kinds }. */
export function parseRefs(value: unknown): BillRef[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((v): BillRef[] => {
    if (typeof v === "string") return [{ ledgerId: v, kinds: null }];
    if (v && typeof v === "object" && typeof (v as { ledgerId?: unknown }).ledgerId === "string") {
      const kinds = (v as { kinds?: unknown }).kinds;
      return [{ ledgerId: (v as { ledgerId: string }).ledgerId, kinds: Array.isArray(kinds) ? PAY_KINDS.filter((k) => kinds.includes(k)) : null }];
    }
    return [];
  });
}

/** The payment's bills with their amounts. One line "rent" when it has no breakdown. */
export function paymentLines(p: Amounts): { kind: PayKind; label: string; amount: number }[] {
  const lines = (["rent", "electric", "water"] as const).flatMap((kind) => {
    const amount = p[`${kind}Amount`] ?? 0;
    return amount > 0 ? [{ kind: kind as PayKind, label: PAY_KIND_LABEL[kind], amount }] : [];
  });
  if (lines.length === 0) return [{ kind: "rent", label: "Payment", amount: p.amount }];
  const rest = round(p.amount - lines.reduce((s, l) => s + l.amount, 0));
  if (rest > 0.009) lines.push({ kind: "other", label: PAY_KIND_LABEL.other, amount: rest });
  return lines;
}

/** The bills a payment covers, month by month. Older payments cover only the kinds they have amounts for. */
export function paymentRefs(p: Amounts & Pick<Payment, "ledgerIds">): { ledgerId: string; kinds: PayKind[] }[] {
  const hasBreakdown = !!(p.rentAmount || p.electricAmount || p.waterAmount);
  const own = hasBreakdown ? paymentLines(p).map((l) => l.kind) : PAY_KINDS;
  return parseRefs(p.ledgerIds).map((r) => ({ ledgerId: r.ledgerId, kinds: r.kinds ?? own }));
}

/** Does this payment include the rent? (An electricity-only payment must not settle the month's rent.) */
export function coversRent(p: Amounts): boolean {
  return !!p.rentAmount || (!p.electricAmount && !p.waterAmount);
}

/**
 * Rent the owner hasn't billed is assumed from the room's rent, but only for
 * due dates well after the tenant was added: a tenant added today who moved
 * in last month doesn't start out owing this month's rent. Earlier rent shows
 * only when the owner adds it to the Monthly Bill Tracker.
 */
export function rentIsAutomatic(tenant: Pick<Tenant, "createdAt" | "moveInDate">, dueDate: Date): boolean {
  const start = tenant.createdAt > tenant.moveInDate ? tenant.createdAt : tenant.moveInDate;
  return daysBetween(dueDate, start) > 3;
}
