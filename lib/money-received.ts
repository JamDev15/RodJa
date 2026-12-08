// Money received, dated by WHEN it came in (not which month the bill is for).
//
// Two ways owners record money:
//  - payments approved on the Payments page: dated by their paid date;
//  - bills marked paid in the Monthly Bill Tracker: dated by when they were
//    marked paid, read from the activity history (every change is logged).
//    Tracker months with no history (marked paid before history existed)
//    count in the month the bill is for.
// If one tenant has both in the same month, the larger is used, so a payment
// recorded in both places isn't counted twice.
//  - Statements & billing: approved payments, dated by their paid-on date,
//    split by the charges they were applied to (anything not yet applied
//    counts as "other").

import type { MonthlyLedger } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export type BillKind = "rent" | "electric" | "water" | "other";
export interface Received {
  at: Date;
  month: string; // "YYYY-MM" in Manila time
  tenantId: string;
  rent: number;
  electric: number;
  water: number;
  other: number;
  total: number;
  source: "payment" | "tracker" | "statement";
  method: string | null;
}

const MANILA = 8 * 3600_000;
export const manilaMonth = (d: Date) => new Date(d.getTime() + MANILA).toISOString().slice(0, 7);
/** Start of a Manila month as a Date. */
export function monthStart(month: string): Date {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1) - MANILA);
}

const BILLS: { kind: BillKind; amount: keyof MonthlyLedger; paidAmount: keyof MonthlyLedger; paid: keyof MonthlyLedger }[] = [
  { kind: "rent", amount: "rentAmount", paidAmount: "rentPaidAmount", paid: "rentPaid" },
  { kind: "electric", amount: "electricAmount", paidAmount: "electricPaidAmount", paid: "electricPaid" },
  { kind: "water", amount: "waterAmount", paidAmount: "waterPaidAmount", paid: "waterPaid" },
  { kind: "other", amount: "otherAmount", paidAmount: "otherPaidAmount", paid: "otherPaid" },
];

type Fields = Record<string, unknown>;
const num = (v: unknown) => (typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" && !isNaN(Number(v)) ? Number(v) : 0);
function paidValue(f: Fields, b: (typeof BILLS)[number]): number {
  const billed = num(f[b.amount]);
  if (f[b.paidAmount] != null) return Math.min(num(f[b.paidAmount]), billed || Infinity);
  return f[b.paid] === true ? billed : 0;
}

/** What one tracker change moved from unpaid to paid (negative if un-marked). */
function deltaOf(changes: Record<string, [unknown, unknown]>, current: MonthlyLedger) {
  const before: Fields = { ...current };
  const after: Fields = { ...current };
  for (const [k, [a, b]] of Object.entries(changes)) {
    before[k] = a;
    after[k] = b;
  }
  const out = { rent: 0, electric: 0, water: 0, other: 0 };
  for (const b of BILLS) out[b.kind] = paidValue(after, b) - paidValue(before, b);
  const carry = (f: Fields) => (f.balancePaid === true ? num(f.balance) : 0);
  out.other += carry(after) - carry(before);
  return out;
}

function trackerPaid(l: MonthlyLedger) {
  const f = l as unknown as Fields;
  const out = { rent: 0, electric: 0, water: 0, other: 0 };
  for (const b of BILLS) out[b.kind] = paidValue(f, b);
  if (l.balancePaid) out.other += l.balance;
  return out;
}

/** Everything received for an account between `from` (inclusive) and `to` (exclusive). */
export async function moneyReceived(accountId: string, from: Date, to: Date): Promise<Received[]> {
  const mine = { unit: { property: { accountId } } };
  const [payments, ledgers, logs, rentPayments] = await Promise.all([
    prisma.payment.findMany({
      where: { status: "approved", tenant: mine, OR: [{ paidDate: { gte: from, lt: to } }, { paidDate: null, updatedAt: { gte: from, lt: to } }] },
      select: { tenantId: true, amount: true, rentAmount: true, electricAmount: true, waterAmount: true, paidDate: true, updatedAt: true, method: true },
    }),
    prisma.monthlyLedger.findMany({ where: { tenant: mine } }),
    prisma.activityLog.findMany({
      where: { accountId, model: "MonthlyLedger", recordId: { not: null } },
      select: { recordId: true, changes: true, createdAt: true },
      orderBy: { createdAt: "asc" },
    }),
    prisma.rentPayment.findMany({
      where: { accountId, status: "APPROVED", paidOn: { gte: new Date(from.getTime() + MANILA - 86400_000), lt: new Date(to.getTime() + MANILA) } },
      select: { tenantId: true, amountCentavos: true, paidOn: true, method: true, allocations: { where: { reversedAt: null }, select: { amountCentavos: true, charge: { select: { type: true } } } } },
    }),
  ]);

  const raw: Received[] = [];
  for (const p of payments) {
    const at = p.paidDate ?? p.updatedAt;
    const rent = p.rentAmount ?? 0, electric = p.electricAmount ?? 0, water = p.waterAmount ?? 0;
    const other = Math.max(0, p.amount - rent - electric - water);
    raw.push({ at, month: manilaMonth(at), tenantId: p.tenantId, rent, electric, water, other, total: p.amount, source: "payment", method: p.method });
  }

  const byId = new Map(ledgers.map((l) => [l.id, l]));
  const withHistory = new Set(logs.map((l) => l.recordId!));
  for (const log of logs) {
    if (log.createdAt < from || log.createdAt >= to) continue;
    const l = byId.get(log.recordId!);
    if (!l || !log.changes) continue;
    const d = deltaOf(log.changes as Record<string, [unknown, unknown]>, l);
    const total = d.rent + d.electric + d.water + d.other;
    if (Math.abs(total) < 0.005) continue;
    raw.push({ at: log.createdAt, month: manilaMonth(log.createdAt), tenantId: l.tenantId, ...d, total, source: "tracker", method: "Marked paid" });
  }
  // Tracker months marked paid before the activity history existed: their bill month.
  for (const l of ledgers) {
    if (withHistory.has(l.id)) continue;
    const at = monthStart(l.month);
    if (at < from || at >= to) continue;
    const d = trackerPaid(l);
    const total = d.rent + d.electric + d.water + d.other;
    if (total < 0.005) continue;
    raw.push({ at, month: l.month, tenantId: l.tenantId, ...d, total, source: "tracker", method: "Marked paid" });
  }

  // Statements & billing payments (a separate ledger: never merged with the others).
  const statementRows: Received[] = [];
  for (const p of rentPayments) {
    const at = new Date(p.paidOn.getTime() - MANILA); // @db.Date = Manila calendar day
    if (at < from || at >= to) continue;
    const split = { rent: 0, electric: 0, water: 0, other: 0 };
    let applied = 0;
    for (const a of p.allocations) {
      split[chargeKind(a.charge.type)] += a.amountCentavos / 100;
      applied += a.amountCentavos;
    }
    split.other += Math.max(0, p.amountCentavos - applied) / 100;
    statementRows.push({ at, month: manilaMonth(at), tenantId: p.tenantId, ...split, total: p.amountCentavos / 100, source: "statement", method: p.method });
  }

  // One tenant, one month: keep the larger source so double-recorded money counts once.
  const groups = new Map<string, { payment: Received[]; tracker: Received[] }>();
  for (const r of raw) {
    const k = `${r.tenantId}|${r.month}`;
    const g = groups.get(k) ?? { payment: [], tracker: [] };
    g[r.source as "payment" | "tracker"].push(r);
    groups.set(k, g);
  }
  const out: Received[] = [];
  const sum = (xs: Received[]) => xs.reduce((s, x) => s + x.total, 0);
  for (const g of groups.values()) out.push(...(sum(g.tracker) > sum(g.payment) ? g.tracker : g.payment));
  out.push(...statementRows);
  return out.sort((a, b) => b.at.getTime() - a.at.getTime());
}

/** Which bill a Statements & billing charge type belongs to. */
export function chargeKind(type: string): BillKind {
  if (type === "RENT") return "rent";
  if (type.startsWith("ELECTRIC")) return "electric";
  if (type.startsWith("WATER")) return "water";
  return "other";
}
