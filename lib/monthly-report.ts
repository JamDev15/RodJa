import ExcelJS from "exceljs";
import { prisma } from "@/lib/prisma";
import { sendMonthlyReport } from "@/lib/email";
import { toPhDateOnly, monthKeyOf, shiftMonthKey } from "@/lib/due-dates";
import { getMonthLabel } from "@/lib/utils";
import { chargeKind, moneyReceived, monthStart } from "@/lib/money-received";
import { statementMonths, statementTenantIds } from "@/lib/unified-bills";
import { EXPENSE_CATEGORIES } from "@/lib/finance/common";

// The landlord's monthly report: one Excel workbook (and CSV copies) with
//   Summary      – billed / collected / not paid for rent, electricity,
//                  water and other; expenses by category; net
//   Bills        – every tenant's bills for the month, paid and unpaid
//   Not paid     – tenants who still owe, electricity and water first
//   Payments     – payments tenants sent for the month and their status
//   Tenants      – everyone on the account (active and past)
//   Expenses     – the month's expenses, categorised (maintenance flagged)
//   Maintenance  – repair requests opened or finished in the month
// Emailed on the 1st (Manila time) for the month that just ended, and
// downloadable / emailable any time from Analytics.

const PESO_FMT = '"₱"#,##0.00';
const r2 = (n: number) => Math.round(n * 100) / 100;

export type BillKey = "rent" | "electric" | "water" | "other";
const BILL_KEYS: { key: BillKey; label: string }[] = [
  { key: "rent", label: "Rent" },
  { key: "electric", label: "Electricity" },
  { key: "water", label: "Water" },
  { key: "other", label: "Other" },
];

export interface BillTotals { billed: number; paid: number; unpaid: number }
export interface MonthlyReportTotals {
  monthLabel: string;
  bills: Record<BillKey, BillTotals>;
  billed: number;
  paid: number;
  unpaid: number;
  /** Money that actually came in during the month (any bill month). */
  collected: number;
  collectedBy: Record<BillKey, number>;
  expenses: number;
  expensesByCategory: { category: string; amount: number }[];
  maintenanceExpenses: number;
  net: number;
  tenants: { active: number; withUnpaid: number };
  unpaidElectric: { tenant: string; room: string; amount: number }[];
  unpaidWater: { tenant: string; room: string; amount: number }[];
  maintenance: { opened: number; completed: number; open: number };
  /** Kept for the old email layout. */
  rent: number;
  electric: number;
  water: number;
  other: number;
}

interface BillRow {
  property: string;
  room: string;
  tenant: string;
  phone: string;
  lines: Record<BillKey, { billed: number; paid: number; unpaid: number }>;
  billed: number;
  paid: number;
  unpaid: number;
  status: string;
  source: string;
}

function ledgerBill(l: Record<string, unknown>, key: BillKey) {
  const billed = Number(l[`${key}Amount`] ?? 0) || 0;
  if (!billed) return { billed: 0, paid: 0, unpaid: 0 };
  const paidAmt = l[`${key}PaidAmount`] as number | null | undefined;
  const paidFlag = l[`${key}Paid`] === true;
  const unpaid = paidAmt != null ? Math.max(0, billed - paidAmt) : paidFlag ? 0 : billed;
  return { billed, paid: r2(billed - unpaid), unpaid: r2(unpaid) };
}

const emptyLines = (): BillRow["lines"] => ({
  rent: { billed: 0, paid: 0, unpaid: 0 },
  electric: { billed: 0, paid: 0, unpaid: 0 },
  water: { billed: 0, paid: 0, unpaid: 0 },
  other: { billed: 0, paid: 0, unpaid: 0 },
});

const statusOf = (billed: number, unpaid: number) => (billed <= 0 ? "No bills" : unpaid <= 0.004 ? "Paid" : unpaid < billed - 0.004 ? "Partly paid" : "Not paid");
const fmtDate = (d: Date | null | undefined) => (d ? toPhDateOnly(d).toISOString().slice(0, 10) : "");

/** Gathers every number and row the report needs. Read-only. */
export async function collectMonthlyReport(accountId: string, monthKey: string) {
  const from = monthStart(monthKey);
  const to = monthStart(shiftMonthKey(monthKey, 1));
  const inAccount = { unit: { property: { accountId } } };

  const [tenants, ledgers, payments, expenses, requests, received] = await Promise.all([
    prisma.tenant.findMany({
      where: { ...inAccount, deletedAt: null },
      include: { unit: { include: { property: { select: { name: true } } } } },
      orderBy: [{ unit: { property: { name: "asc" } } }, { unit: { unitNumber: "asc" } }],
    }),
    prisma.monthlyLedger.findMany({ where: { month: monthKey, tenant: { ...inAccount, deletedAt: null } } }),
    prisma.payment.findMany({
      where: { month: monthKey, tenant: { ...inAccount, deletedAt: null } },
      include: { tenant: { include: { unit: { include: { property: { select: { name: true } } } } } } },
      orderBy: { createdAt: "asc" },
    }),
    prisma.expense.findMany({
      where: { accountId, status: "RECORDED", incurredOn: { gte: from, lt: to } },
      orderBy: { incurredOn: "asc" },
    }),
    prisma.maintenanceRequest.findMany({
      where: {
        OR: [{ accountId }, { accountId: null, tenant: inAccount }],
        AND: [{ OR: [{ createdAt: { gte: from, lt: to } }, { resolvedAt: { gte: from, lt: to } }] }],
      },
      include: { tenant: { select: { name: true } } },
      orderBy: { createdAt: "asc" },
    }),
    moneyReceived(accountId, from, to),
  ]);

  const [properties, units, openRepairs] = await Promise.all([
    prisma.property.findMany({ where: { accountId }, select: { id: true, name: true } }),
    prisma.unit.findMany({ where: { property: { accountId } }, select: { id: true, unitNumber: true } }),
    prisma.maintenanceRequest.count({ where: { OR: [{ accountId }, { accountId: null, tenant: inAccount }], status: { notIn: ["COMPLETED", "CANCELLED", "resolved", "closed"] } } }),
  ]);
  const propName = new Map(properties.map((p) => [p.id, p.name]));
  const unitName = new Map(units.map((u) => [u.id, u.unitNumber]));

  // ── Bills by tenant: the Monthly Bill Tracker, or the month's payment for
  //    tenants billed the simple way (rent only).
  const ledgerOf = new Map(ledgers.map((l) => [l.tenantId, l]));
  const billRows: BillRow[] = [];
  // Properties on Statements & billing: that month's issued statement charges.
  const onStatements = await statementTenantIds(accountId);
  const stmt = await statementMonths(tenants.filter((t) => onStatements.has(t.id)).map((t) => t.id), monthKey);
  for (const t of tenants) {
    const l = ledgerOf.get(t.id);
    const lines = emptyLines();
    let source = "";
    const sm = stmt.get(t.id);
    if (sm) {
      for (const { key } of BILL_KEYS) {
        const x = sm.lines[key];
        lines[key] = { billed: x.amount, paid: r2(x.amount - x.unpaid), unpaid: x.unpaid };
      }
      if (BILL_KEYS.every(({ key }) => !lines[key].billed) && !t.isActive) continue;
      source = "Statements";
    } else if (l) {
      for (const { key } of BILL_KEYS) lines[key] = ledgerBill(l as unknown as Record<string, unknown>, key);
      if (l.balance > 0) {
        const carried = l.balancePaid ? 0 : l.balance;
        lines.other = { billed: r2(lines.other.billed + l.balance), paid: r2(lines.other.paid + (l.balance - carried)), unpaid: r2(lines.other.unpaid + carried) };
      }
      source = "Bill tracker";
    } else {
      const p = payments.filter((x) => x.tenantId === t.id).sort((a, b) => (a.status === "approved" ? -1 : 1) - (b.status === "approved" ? -1 : 1))[0];
      if (p && p.status !== "waived") {
        const paid = p.status === "approved" ? p.amount : 0;
        lines.rent = { billed: p.amount, paid, unpaid: r2(p.amount - paid) };
        source = "Payment";
      } else if (!t.isActive) continue; // past tenant with nothing this month
    }
    const billed = r2(BILL_KEYS.reduce((s, { key }) => s + lines[key].billed, 0));
    const paid = r2(BILL_KEYS.reduce((s, { key }) => s + lines[key].paid, 0));
    const unpaid = r2(BILL_KEYS.reduce((s, { key }) => s + lines[key].unpaid, 0));
    billRows.push({ property: t.unit.property.name, room: t.unit.unitNumber, tenant: t.name, phone: t.phone, lines, billed, paid, unpaid, status: statusOf(billed, unpaid), source });
  }

  const bills = Object.fromEntries(BILL_KEYS.map(({ key }) => [key, {
    billed: r2(billRows.reduce((s, b) => s + b.lines[key].billed, 0)),
    paid: r2(billRows.reduce((s, b) => s + b.lines[key].paid, 0)),
    unpaid: r2(billRows.reduce((s, b) => s + b.lines[key].unpaid, 0)),
  }])) as Record<BillKey, BillTotals>;

  const collectedBy = { rent: 0, electric: 0, water: 0, other: 0 } as Record<BillKey, number>;
  for (const r of received) for (const { key } of BILL_KEYS) collectedBy[key] = r2(collectedBy[key] + (r[key] ?? 0));
  const collected = r2(received.reduce((s, r) => s + r.total, 0));

  // ── Expenses, by category; maintenance = repairs category or tied to a repair.
  const expenseRows = expenses.map((e) => ({
    date: fmtDate(e.incurredOn),
    property: propName.get(e.propertyId) ?? "",
    room: e.unitId ? unitName.get(e.unitId) ?? "" : "",
    category: EXPENSE_CATEGORIES[e.category as keyof typeof EXPENSE_CATEGORIES] ?? e.category,
    maintenance: e.category === "REPAIRS_MAINTENANCE" || !!e.maintenanceRequestId,
    description: e.description,
    vendor: e.vendor ?? "",
    amount: e.amountCentavos / 100,
    method: e.method ?? "",
    paidOn: fmtDate(e.paidOn),
    reference: e.referenceNumber ?? "",
    maintenanceRequestId: e.maintenanceRequestId,
  }));
  const byCat = new Map<string, number>();
  for (const e of expenseRows) byCat.set(e.category, r2((byCat.get(e.category) ?? 0) + e.amount));
  const expensesByCategory = [...byCat.entries()].map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount);
  const expenseTotal = r2(expenseRows.reduce((s, e) => s + e.amount, 0));
  const maintenanceExpenses = r2(expenseRows.filter((e) => e.maintenance).reduce((s, e) => s + e.amount, 0));
  const costByRequest = new Map<string, number>();
  for (const e of expenseRows) if (e.maintenanceRequestId) costByRequest.set(e.maintenanceRequestId, r2((costByRequest.get(e.maintenanceRequestId) ?? 0) + e.amount));

  const maintenanceRows = requests.map((m) => ({
    opened: fmtDate(m.createdAt),
    finished: fmtDate(m.resolvedAt),
    property: m.propertyId ? propName.get(m.propertyId) ?? "" : "",
    room: m.unitId ? unitName.get(m.unitId) ?? "" : "",
    tenant: m.tenant?.name ?? "",
    title: m.title,
    category: m.category ?? "",
    priority: m.priority,
    status: m.status,
    cost: costByRequest.get(m.id) ?? 0,
  }));

  const unpaidOf = (key: BillKey) => billRows.filter((b) => b.lines[key].unpaid > 0.004).map((b) => ({ tenant: b.tenant, room: `${b.property} – ${b.room}`, amount: b.lines[key].unpaid }));
  const billed = r2(billRows.reduce((s, b) => s + b.billed, 0));
  const paid = r2(billRows.reduce((s, b) => s + b.paid, 0));
  const unpaid = r2(billRows.reduce((s, b) => s + b.unpaid, 0));

  const totals: MonthlyReportTotals = {
    monthLabel: getMonthLabel(monthKey),
    bills,
    billed,
    paid,
    unpaid,
    collected,
    collectedBy,
    expenses: expenseTotal,
    expensesByCategory,
    maintenanceExpenses,
    net: r2(collected - expenseTotal),
    tenants: { active: tenants.filter((t) => t.isActive).length, withUnpaid: billRows.filter((b) => b.unpaid > 0.004).length },
    unpaidElectric: unpaidOf("electric"),
    unpaidWater: unpaidOf("water"),
    maintenance: {
      opened: requests.filter((m) => m.createdAt >= from && m.createdAt < to).length,
      completed: requests.filter((m) => m.resolvedAt && m.resolvedAt >= from && m.resolvedAt < to).length,
      open: openRepairs,
    },
    rent: collectedBy.rent,
    electric: collectedBy.electric,
    water: collectedBy.water,
    other: collectedBy.other,
  };

  // Statements & billing payments for the month (by paid-on date).
  const rentPayments = await prisma.rentPayment.findMany({
    where: { accountId, tenant: { deletedAt: null }, paidOn: { gte: new Date(`${monthKey}-01T00:00:00Z`), lt: new Date(`${shiftMonthKey(monthKey, 1)}-01T00:00:00Z`) } },
    include: { tenant: { include: { unit: { include: { property: { select: { name: true } } } } } }, allocations: { where: { reversedAt: null }, select: { amountCentavos: true, charge: { select: { type: true } } } } },
    orderBy: { paidOn: "asc" },
  });
  const statementPaymentRows = rentPayments.map((p) => {
    const split = { rent: 0, electric: 0, water: 0, other: 0 };
    let applied = 0;
    for (const a of p.allocations) { split[chargeKind(a.charge.type)] += a.amountCentavos / 100; applied += a.amountCentavos; }
    split.other += Math.max(0, p.amountCentavos - applied) / 100;
    return {
      tenant: p.tenant.name,
      property: p.tenant.unit.property.name,
      room: p.tenant.unit.unitNumber,
      ...split,
      total: p.amountCentavos / 100,
      status: p.status.toLowerCase(),
      method: p.method,
      sent: fmtDate(p.createdAt),
      paid: p.status === "APPROVED" ? fmtDate(p.reviewedAt ?? p.paidOn) : "",
      note: p.rejectedReason ?? p.reversalReason ?? (p.receiptNumber ? `Receipt ${p.receiptNumber}` : ""),
    };
  });

  const paymentRows = [...payments.map((p) => {
    const rent = p.rentAmount ?? 0;
    const electric = p.electricAmount ?? 0;
    const water = p.waterAmount ?? 0;
    return {
      tenant: p.tenant.name,
      property: p.tenant.unit.property.name,
      room: p.tenant.unit.unitNumber,
      rent,
      electric,
      water,
      other: r2(Math.max(0, p.amount - rent - electric - water)),
      total: p.amount,
      status: p.status === "pending" && p.rejectedReason ? "rejected" : p.status,
      method: p.method ?? "",
      sent: fmtDate(p.createdAt),
      paid: fmtDate(p.paidDate),
      note: p.rejectedReason ?? "",
    };
  }), ...statementPaymentRows];

  const tenantRows = tenants.map((t) => ({
    property: t.unit.property.name,
    room: t.unit.unitNumber,
    tenant: t.name,
    phone: t.phone,
    email: t.email ?? "",
    movedIn: fmtDate(t.moveInDate),
    rent: t.unit.rentAmount,
    status: t.isActive ? "Active" : "Past",
    owes: billRows.find((b) => b.tenant === t.name && b.room === t.unit.unitNumber && b.property === t.unit.property.name)?.unpaid ?? 0,
  }));

  return { totals, billRows, paymentRows, tenantRows, expenseRows, maintenanceRows };
}

type Report = Awaited<ReturnType<typeof collectMonthlyReport>>;

// ── Sheets / CSV ─────────────────────────────────────────────────────────────

interface Col { header: string; key: string; width: number; money?: boolean }
interface Table { name: string; cols: Col[]; rows: Record<string, unknown>[] }

function tables(r: Report): Table[] {
  const billCols: Col[] = [
    { header: "Property", key: "property", width: 18 },
    { header: "Room", key: "room", width: 8 },
    { header: "Tenant", key: "tenant", width: 24 },
    { header: "Phone", key: "phone", width: 14 },
  ];
  for (const { key, label } of BILL_KEYS) {
    billCols.push({ header: `${label} billed`, key: `${key}Billed`, width: 13, money: true });
    billCols.push({ header: `${label} paid`, key: `${key}Paid`, width: 13, money: true });
    billCols.push({ header: `${label} not paid`, key: `${key}Unpaid`, width: 14, money: true });
  }
  billCols.push(
    { header: "Total billed", key: "billed", width: 13, money: true },
    { header: "Total paid", key: "paid", width: 13, money: true },
    { header: "Total not paid", key: "unpaid", width: 14, money: true },
    { header: "Status", key: "status", width: 12 },
    { header: "Source", key: "source", width: 13 },
  );
  const flat = (b: BillRow) => {
    const o: Record<string, unknown> = { property: b.property, room: b.room, tenant: b.tenant, phone: b.phone, billed: b.billed, paid: b.paid, unpaid: b.unpaid, status: b.status, source: b.source };
    for (const { key } of BILL_KEYS) {
      o[`${key}Billed`] = b.lines[key].billed;
      o[`${key}Paid`] = b.lines[key].paid;
      o[`${key}Unpaid`] = b.lines[key].unpaid;
    }
    return o;
  };
  const owing = r.billRows.filter((b) => b.unpaid > 0.004).sort((a, b) => (b.lines.electric.unpaid + b.lines.water.unpaid) - (a.lines.electric.unpaid + a.lines.water.unpaid));
  return [
    { name: "Bills", cols: billCols, rows: r.billRows.map(flat) },
    {
      name: "Not paid",
      cols: [
        { header: "Property", key: "property", width: 18 },
        { header: "Room", key: "room", width: 8 },
        { header: "Tenant", key: "tenant", width: 24 },
        { header: "Phone", key: "phone", width: 14 },
        { header: "Electricity not paid", key: "electricUnpaid", width: 18, money: true },
        { header: "Water not paid", key: "waterUnpaid", width: 15, money: true },
        { header: "Rent not paid", key: "rentUnpaid", width: 14, money: true },
        { header: "Other not paid", key: "otherUnpaid", width: 14, money: true },
        { header: "Total not paid", key: "unpaid", width: 14, money: true },
      ],
      rows: owing.map(flat),
    },
    {
      name: "Payments",
      cols: [
        { header: "Tenant", key: "tenant", width: 24 },
        { header: "Property", key: "property", width: 18 },
        { header: "Room", key: "room", width: 8 },
        { header: "Rent", key: "rent", width: 12, money: true },
        { header: "Electricity", key: "electric", width: 12, money: true },
        { header: "Water", key: "water", width: 12, money: true },
        { header: "Other", key: "other", width: 12, money: true },
        { header: "Total", key: "total", width: 12, money: true },
        { header: "Status", key: "status", width: 12 },
        { header: "Method", key: "method", width: 10 },
        { header: "Sent", key: "sent", width: 12 },
        { header: "Approved", key: "paid", width: 12 },
        { header: "Note", key: "note", width: 30 },
      ],
      rows: r.paymentRows,
    },
    {
      name: "Tenants",
      cols: [
        { header: "Property", key: "property", width: 18 },
        { header: "Room", key: "room", width: 8 },
        { header: "Tenant", key: "tenant", width: 24 },
        { header: "Phone", key: "phone", width: 14 },
        { header: "Email", key: "email", width: 26 },
        { header: "Moved in", key: "movedIn", width: 12 },
        { header: "Monthly rent", key: "rent", width: 13, money: true },
        { header: "Status", key: "status", width: 9 },
        { header: "Owes this month", key: "owes", width: 15, money: true },
      ],
      rows: r.tenantRows,
    },
    {
      name: "Expenses",
      cols: [
        { header: "Date", key: "date", width: 12 },
        { header: "Property", key: "property", width: 18 },
        { header: "Room", key: "room", width: 8 },
        { header: "Category", key: "category", width: 24 },
        { header: "Maintenance", key: "maint", width: 12 },
        { header: "Description", key: "description", width: 34 },
        { header: "Vendor", key: "vendor", width: 18 },
        { header: "Amount", key: "amount", width: 13, money: true },
        { header: "Method", key: "method", width: 10 },
        { header: "Paid on", key: "paidOn", width: 12 },
        { header: "Reference", key: "reference", width: 14 },
      ],
      rows: r.expenseRows.map((e) => ({ ...e, maint: e.maintenance ? "Yes" : "" })),
    },
    {
      name: "Maintenance",
      cols: [
        { header: "Opened", key: "opened", width: 12 },
        { header: "Finished", key: "finished", width: 12 },
        { header: "Property", key: "property", width: 18 },
        { header: "Room", key: "room", width: 8 },
        { header: "Tenant", key: "tenant", width: 22 },
        { header: "Request", key: "title", width: 30 },
        { header: "Category", key: "category", width: 14 },
        { header: "Priority", key: "priority", width: 10 },
        { header: "Status", key: "status", width: 12 },
        { header: "Cost (expenses)", key: "cost", width: 15, money: true },
      ],
      rows: r.maintenanceRows,
    },
  ];
}

function csvOf(t: Table): string {
  const cell = (v: unknown, money?: boolean): string => {
    if (v == null || v === "") return "";
    if (money && typeof v === "number") return v.toFixed(2);
    let s = String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // no spreadsheet formulas
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [t.cols.map((c) => cell(c.header)).join(",")];
  for (const row of t.rows) lines.push(t.cols.map((c) => cell(row[c.key], c.money)).join(","));
  return "﻿" + lines.join("\r\n") + "\r\n"; // BOM so Excel reads ₱ and ñ
}

/** CSV of one part of the report: bills | unpaid | payments | tenants | expenses | maintenance. */
export function reportCsv(r: Report, part: string): { filename: string; csv: string } | null {
  const names: Record<string, string> = { bills: "Bills", unpaid: "Not paid", payments: "Payments", tenants: "Tenants", expenses: "Expenses", maintenance: "Maintenance" };
  const t = tables(r).find((x) => x.name === names[part]);
  return t ? { filename: `${t.name.replace(/\s+/g, "-")}.csv`, csv: csvOf(t) } : null;
}

export async function reportWorkbook(r: Report): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "TenantHub";
  wb.created = new Date();
  const t = r.totals;

  const s = wb.addWorksheet("Summary");
  s.columns = [
    { header: t.monthLabel, key: "a", width: 34 },
    { header: "Billed", key: "billed", width: 15 },
    { header: "Paid", key: "paid", width: 15 },
    { header: "Not paid", key: "unpaid", width: 15 },
  ];
  for (const { key, label } of BILL_KEYS) s.addRow({ a: label, ...t.bills[key] });
  s.addRow({ a: "Total", billed: t.billed, paid: t.paid, unpaid: t.unpaid }).font = { bold: true };
  s.addRow({});
  s.addRow({ a: "Money received this month", billed: "Amount" }).font = { bold: true };
  for (const { key, label } of BILL_KEYS) s.addRow({ a: `  ${label}`, billed: t.collectedBy[key] });
  s.addRow({ a: "Total received", billed: t.collected }).font = { bold: true };
  s.addRow({});
  s.addRow({ a: "Expenses by category", billed: "Amount" }).font = { bold: true };
  for (const c of t.expensesByCategory) s.addRow({ a: `  ${c.category}`, billed: c.amount });
  s.addRow({ a: "  of which maintenance / repairs", billed: t.maintenanceExpenses });
  s.addRow({ a: "Total expenses", billed: t.expenses }).font = { bold: true };
  s.addRow({});
  s.addRow({ a: "Net (received − expenses)", billed: t.net }).font = { bold: true };
  s.addRow({});
  s.addRow({ a: "Active tenants", billed: t.tenants.active });
  s.addRow({ a: "Tenants with unpaid bills", billed: t.tenants.withUnpaid });
  s.addRow({ a: "Repair requests opened", billed: t.maintenance.opened });
  s.addRow({ a: "Repair requests finished", billed: t.maintenance.completed });
  s.addRow({ a: "Repair requests still open", billed: t.maintenance.open });
  s.getRow(1).font = { bold: true };
  for (const k of ["billed", "paid", "unpaid"]) s.getColumn(k).numFmt = PESO_FMT;
  // counts are plain numbers
  for (let i = s.rowCount - 4; i <= s.rowCount; i++) s.getRow(i).getCell(2).numFmt = "0";

  for (const tb of tables(r)) {
    const ws = wb.addWorksheet(tb.name);
    ws.columns = tb.cols.map((c) => ({ header: c.header, key: c.key, width: c.width }));
    ws.addRows(tb.rows);
    ws.getRow(1).font = { bold: true };
    ws.views = [{ state: "frozen", ySplit: 1 }];
    for (const c of tb.cols) if (c.money) ws.getColumn(c.key).numFmt = PESO_FMT;
  }
  // exceljs declares its own Buffer type; Buffer.from gives a real Node Buffer.
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** Workbook + CSV attachments + totals for one account/month. */
export async function buildMonthlyReport(accountId: string, monthKey: string) {
  const r = await collectMonthlyReport(accountId, monthKey);
  const xlsx = await reportWorkbook(r);
  const tag = monthKey;
  const attachments = [
    { filename: `TenantHub-Report-${tag}.xlsx`, content: xlsx },
    ...(["bills", "unpaid", "payments", "expenses"] as const).map((part) => {
      const c = reportCsv(r, part)!;
      return { filename: `${tag}-${c.filename}`, content: Buffer.from(c.csv, "utf8") };
    }),
  ];
  return { report: r, xlsx, attachments, totals: r.totals };
}

/** Kept for callers of the old name. */
export async function buildMonthlyReportWorkbook(accountId: string, monthKey: string) {
  const { xlsx, totals } = await buildMonthlyReport(accountId, monthKey);
  return { buffer: xlsx, totals, monthLabel: totals.monthLabel };
}

/** Builds and emails one account's report for `monthKey` to the owner. */
export async function emailMonthlyReport(accountId: string, monthKey: string, to?: string): Promise<boolean> {
  const account = await prisma.account.findUnique({ where: { id: accountId }, select: { id: true, email: true, ownerName: true, name: true } });
  if (!account) return false;
  const { totals, attachments } = await buildMonthlyReport(accountId, monthKey);
  return sendMonthlyReport(to ?? account.email, account.ownerName, totals, attachments, {
    accountId: account.id,
    recipientType: "owner",
    recipientName: account.ownerName,
    category: "report",
  });
}

export interface MonthlyReportSweepResult {
  sent: number;
  skipped: number;
  failed: number;
}

/**
 * Month-end report, run from the daily cron. On the 1st (Manila time) every
 * active account gets the report for the month that just ended, so the whole
 * month's payments are in it. Each account is claimed in MonthlyReportLog
 * before sending, so two cron runs at once never email twice; a failed send
 * releases the claim and the next day's run tries again.
 */
export async function runMonthlyReportSweep(now: Date = new Date()): Promise<MonthlyReportSweepResult> {
  const result: MonthlyReportSweepResult = { sent: 0, skipped: 0, failed: 0 };
  const day = toPhDateOnly(now).getUTCDate();
  if (day > 3) return result; // 1st, with two days of retries
  const monthKey = shiftMonthKey(monthKeyOf(now), -1);

  const accounts = await prisma.account.findMany({ where: { isActive: true }, select: { id: true } });
  for (const account of accounts) {
    let claimId: string | null = null;
    try {
      claimId = (await prisma.monthlyReportLog.create({ data: { accountId: account.id, monthKey }, select: { id: true } })).id;
    } catch {
      result.skipped++; // already sent (or being sent) this month
      continue;
    }
    try {
      if (await emailMonthlyReport(account.id, monthKey)) {
        result.sent++;
        continue;
      }
    } catch (err) {
      console.error(`[monthly-report] ${account.id} ${monthKey} failed:`, err);
    }
    result.failed++;
    await prisma.monthlyReportLog.delete({ where: { id: claimId } }).catch(() => {});
  }
  return result;
}
