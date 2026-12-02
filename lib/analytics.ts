// Analytics: money received per month and per bill type, with the payments
// behind each number, for the Analytics pages and their CSV / Excel downloads.

import { prisma } from "@/lib/prisma";
import { shiftMonthKey } from "@/lib/due-dates";
import { getMonthLabel } from "@/lib/utils";
import { manilaMonth, moneyReceived, monthStart, type Received } from "@/lib/money-received";
import type { Column, Row, Sheet } from "@/lib/export/datasets";

export const KINDS = ["rent", "electric", "water", "other"] as const;
export type Kind = (typeof KINDS)[number];
export const KIND_LABEL: Record<Kind, string> = { rent: "Rent", electric: "Electric (Kuryente)", water: "Water", other: "Other" };
export const isKind = (v: unknown): v is Kind => typeof v === "string" && (KINDS as readonly string[]).includes(v);
export const isMonth = (v: unknown): v is string => typeof v === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);

export interface Entry extends Received {
  tenantName: string;
  unit: string;
  property: string;
}
export interface MonthTotals {
  month: string;
  label: string;
  rent: number;
  electric: number;
  water: number;
  other: number;
  total: number;
  count: number;
}

/** Money received from `fromMonth` to `toMonth` (inclusive), newest first, with tenant names. */
export async function entriesBetween(accountId: string, fromMonth: string, toMonth: string): Promise<Entry[]> {
  const received = await moneyReceived(accountId, monthStart(fromMonth), monthStart(shiftMonthKey(toMonth, 1)));
  const ids = [...new Set(received.map((r) => r.tenantId))];
  const tenants = await prisma.tenant.findMany({
    where: { id: { in: ids } },
    select: { id: true, name: true, unit: { select: { unitNumber: true, property: { select: { name: true } } } } },
  });
  const byId = new Map(tenants.map((t) => [t.id, t]));
  return received
    .filter((r) => Math.abs(r.total) > 0.004)
    .map((r) => {
      const t = byId.get(r.tenantId);
      return { ...r, tenantName: t?.name ?? "Former tenant", unit: t?.unit.unitNumber ?? "—", property: t?.unit.property.name ?? "—" };
    });
}

/** The first month this account received money (or was created), for "All time". */
export async function firstMonth(accountId: string): Promise<string> {
  const account = await prisma.account.findUnique({ where: { id: accountId }, select: { createdAt: true } });
  const [pay, ledger] = await Promise.all([
    prisma.payment.findFirst({ where: { status: "approved", tenant: { unit: { property: { accountId } } } }, orderBy: { month: "asc" }, select: { month: true } }),
    prisma.monthlyLedger.findFirst({ where: { tenant: { unit: { property: { accountId } } } }, orderBy: { month: "asc" }, select: { month: true } }),
  ]);
  const candidates = [account ? manilaMonth(account.createdAt) : null, pay?.month, ledger?.month].filter(isMonth);
  return candidates.sort()[0] ?? manilaMonth(new Date());
}

export function monthsBetween(fromMonth: string, toMonth: string): string[] {
  const out: string[] = [];
  for (let m = fromMonth; m <= toMonth && out.length < 600; m = shiftMonthKey(m, 1)) out.push(m);
  return out;
}

export function totalsByMonth(entries: Entry[], months: string[]): MonthTotals[] {
  const map = new Map(months.map((m) => [m, { month: m, label: getMonthLabel(m), rent: 0, electric: 0, water: 0, other: 0, total: 0, count: 0 }]));
  for (const e of entries) {
    const row = map.get(e.month);
    if (!row) continue;
    row.rent += e.rent;
    row.electric += e.electric;
    row.water += e.water;
    row.other += e.other;
    row.total += e.total;
    row.count++;
  }
  return months.map((m) => map.get(m)!);
}

export const sumOf = (rows: MonthTotals[], key: Kind | "total") => rows.reduce((s, r) => s + r[key], 0);
const round2 = (n: number) => Math.round(n * 100) / 100;
const manilaDay = (d: Date) => new Date(d.getTime() + 8 * 3600_000).toISOString().slice(0, 10);

/** Spreadsheet tabs: totals per month, and every payment behind them. `kind` narrows to one bill type. */
export function analyticsSheets(entries: Entry[], months: MonthTotals[], kind: Kind | null): Sheet[] {
  const kinds: Kind[] = kind ? [kind] : [...KINDS];
  const monthCols: Column[] = [
    { key: "month", label: "Month", kind: "text", width: 16 },
    ...kinds.map((k) => ({ key: k, label: KIND_LABEL[k], kind: "pesos" as const, width: 16 })),
    ...(kind ? [] : [{ key: "total", label: "Total", kind: "pesos" as const, width: 16 }]),
  ];
  const monthRows: Row[] = [...months].reverse().map((m) => {
    const r: Row = { month: m.label };
    for (const k of kinds) r[k] = round2(m[k]);
    if (!kind) r.total = round2(m.total);
    return r;
  });
  const payCols: Column[] = [
    { key: "date", label: "Date received", kind: "date", width: 14 },
    { key: "month", label: "Month", kind: "text", width: 16 },
    { key: "tenant", label: "Tenant", kind: "text", width: 24 },
    { key: "property", label: "Property", kind: "text", width: 22 },
    { key: "unit", label: "Unit", kind: "text", width: 10 },
    ...kinds.map((k) => ({ key: k, label: KIND_LABEL[k], kind: "pesos" as const, width: 14 })),
    ...(kind ? [] : [{ key: "total", label: "Total", kind: "pesos" as const, width: 14 }]),
    { key: "how", label: "Recorded as", kind: "text", width: 16 },
  ];
  const payRows: Row[] = entries
    .filter((e) => !kind || Math.abs(e[kind]) > 0.004)
    .map((e) => {
      const r: Row = { date: manilaDay(e.at), month: getMonthLabel(e.month), tenant: e.tenantName, property: e.property, unit: e.unit, how: e.method ?? (e.source === "tracker" ? "Marked paid" : "Payment") };
      for (const k of kinds) r[k] = round2(e[k]);
      if (!kind) r.total = round2(e.total);
      return r;
    });
  const name = kind ? KIND_LABEL[kind] : "All bills";
  return [
    { key: "payments", title: `${name} by month`.slice(0, 31), columns: monthCols, rows: monthRows } as unknown as Sheet,
    { key: "payments", title: `${name} payments`.slice(0, 31), columns: payCols, rows: payRows } as unknown as Sheet,
  ];
}
